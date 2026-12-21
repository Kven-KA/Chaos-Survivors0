// Локальные рекорды. Classic и Endless хранятся раздельно под разными ключами.

export const CLASSIC_RECORDS_KEY = 'chaos-survivors-records';
export const ENDLESS_RECORDS_KEY = 'chaos-survivors-endless-records';

export function defaultClassicRecords() {
  return { victories: 0, bestTime: null };
}

export function defaultEndlessRecords() {
  return { maxWave: 0, maxLevel: 0, maxTime: 0, maxKills: 0 };
}

export function normalizeClassicRecords(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  return {
    victories: Number.isFinite(r.victories) && r.victories > 0 ? Math.floor(r.victories) : 0,
    bestTime: typeof r.bestTime === 'number' && Number.isFinite(r.bestTime) && r.bestTime >= 0 ? r.bestTime : null,
  };
}

export function normalizeEndlessRecords(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const num = (v) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0);
  return {
    maxWave: Math.floor(num(r.maxWave)),
    maxLevel: Math.floor(num(r.maxLevel)),
    maxTime: num(r.maxTime),
    maxKills: Math.floor(num(r.maxKills)),
  };
}

function getStorage(storage) {
  if (storage) return storage;
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

function load(key, normalize, fallback, storage) {
  const store = getStorage(storage);
  if (!store) return fallback();
  try {
    const raw = store.getItem(key);
    if (raw) return normalize(JSON.parse(raw));
  } catch {
    /* ignore */
  }
  return fallback();
}

function save(key, records, storage) {
  const store = getStorage(storage);
  if (!store) return false;
  try {
    store.setItem(key, JSON.stringify(records));
    return true;
  } catch {
    return false;
  }
}

export function loadClassicRecords(storage) {
  return load(CLASSIC_RECORDS_KEY, normalizeClassicRecords, defaultClassicRecords, storage);
}

export function saveClassicRecords(records, storage) {
  return save(CLASSIC_RECORDS_KEY, normalizeClassicRecords(records), storage);
}

export function loadEndlessRecords(storage) {
  return load(ENDLESS_RECORDS_KEY, normalizeEndlessRecords, defaultEndlessRecords, storage);
}

export function saveEndlessRecords(records, storage) {
  return save(ENDLESS_RECORDS_KEY, normalizeEndlessRecords(records), storage);
}

// Обновляет рекорды Endless по статистике забега. Возвращает новые записи и флаги рекордов.
export function updateEndlessRecords(records, stats = {}) {
  const base = normalizeEndlessRecords(records);
  const wave = Number.isFinite(stats.wave) ? Math.max(0, Math.floor(stats.wave)) : 0;
  const level = Number.isFinite(stats.level) ? Math.max(0, Math.floor(stats.level)) : 0;
  const time = Number.isFinite(stats.time) ? Math.max(0, stats.time) : 0;
  const kills = Number.isFinite(stats.kills) ? Math.max(0, Math.floor(stats.kills)) : 0;

  const next = { ...base };
  const newRecords = { maxWave: false, maxLevel: false, maxTime: false, maxKills: false };

  if (wave > next.maxWave) {
    next.maxWave = wave;
    newRecords.maxWave = true;
  }
  if (level > next.maxLevel) {
    next.maxLevel = level;
    newRecords.maxLevel = true;
  }
  if (time > next.maxTime) {
    next.maxTime = time;
    newRecords.maxTime = true;
  }
  if (kills > next.maxKills) {
    next.maxKills = kills;
    newRecords.maxKills = true;
  }

  return { records: next, newRecords };
}
