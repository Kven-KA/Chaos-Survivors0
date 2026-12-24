// Волны: данные и контроллер появления врагов.
// Classic/Chaos — 15 волн. Endless продолжается после 15-й.

import { rand } from '../core/utils.js';
import { BOSS_IDS, ENDLESS_LIMITS, GAME } from './config.js';

export const ENEMY_KINDS = ['ground', 'flyer', 'runner', 'brute', 'caster', 'support', 'elite'];

function wave(n, o) {
  return {
    wave: n,
    title: `Волна ${n}`,
    subtitle: '',
    ground: 0,
    flyer: 0,
    runner: 0,
    brute: 0,
    caster: 0,
    support: 0,
    elite: 0,
    interval: 0.7,
    maxAlive: 16,
    hpMul: 1,
    dmgMul: 1,
    speedMul: 1,
    xpMul: 1,
    ...o,
  };
}

export const WAVES = [
  wave(1, {
    subtitle: 'Голодные твари выходят из тьмы',
    ground: 12,
    interval: 0.8,
    maxAlive: 8,
    hpMul: 1.0,
    dmgMul: 1.0,
  }),
  wave(2, {
    subtitle: 'В небе появились Плакальщики',
    ground: 12,
    flyer: 5,
    interval: 0.8,
    maxAlive: 11,
    hpMul: 1.08,
    dmgMul: 1.02,
  }),
  wave(3, {
    subtitle: 'Быстрые гончие Хаоса',
    ground: 14,
    flyer: 6,
    runner: 4,
    interval: 0.72,
    maxAlive: 14,
    hpMul: 1.42,
    dmgMul: 1.12,
    speedMul: 1.02,
  }),
  wave(4, {
    subtitle: 'Тьма сгущается, земля дрожит',
    ground: 18,
    flyer: 7,
    runner: 5,
    brute: 3,
    interval: 0.65,
    maxAlive: 17,
    hpMul: 1.85,
    dmgMul: 1.24,
    speedMul: 1.04,
  }),
  wave(5, {
    subtitle: 'Мини-босс: Мясник Бездны',
    ground: 6,
    interval: 2.4,
    maxAlive: 9,
    hpMul: 2.2,
    dmgMul: 1.3,
    speedMul: 1.06,
    boss: BOSS_IDS.butcher,
    bossDelay: 1.1,
  }),
  wave(6, {
    subtitle: 'Культисты открывают разломы',
    ground: 20,
    flyer: 8,
    runner: 6,
    brute: 4,
    caster: 3,
    interval: 0.6,
    maxAlive: 19,
    hpMul: 2.55,
    dmgMul: 1.4,
    speedMul: 1.07,
  }),
  wave(7, {
    subtitle: 'Глашатаи Хаоса усиливают орду',
    ground: 22,
    flyer: 10,
    runner: 7,
    brute: 5,
    caster: 4,
    support: 2,
    interval: 0.56,
    maxAlive: 21,
    hpMul: 2.95,
    dmgMul: 1.5,
    speedMul: 1.08,
  }),
  wave(8, {
    subtitle: 'Из разломов выходят элиты',
    ground: 24,
    flyer: 11,
    runner: 8,
    brute: 6,
    caster: 5,
    support: 2,
    elite: 1,
    interval: 0.52,
    maxAlive: 23,
    hpMul: 3.3,
    dmgMul: 1.58,
    speedMul: 1.1,
  }),
  wave(9, {
    subtitle: 'Последний натиск перед Ткачом',
    ground: 26,
    flyer: 12,
    runner: 10,
    brute: 7,
    caster: 6,
    support: 3,
    elite: 2,
    interval: 0.48,
    maxAlive: 25,
    hpMul: 3.7,
    dmgMul: 1.68,
    speedMul: 1.12,
  }),
  wave(10, {
    subtitle: 'Мини-босс: Ткач Бездны',
    ground: 4,
    flyer: 2,
    caster: 2,
    interval: 1.8,
    maxAlive: 13,
    hpMul: 4.05,
    dmgMul: 1.72,
    speedMul: 1.13,
    boss: BOSS_IDS.weaver,
    bossDelay: 1.0,
    bossHpMul: 1.05,
  }),
  wave(11, {
    subtitle: 'Арена трещит по швам',
    ground: 28,
    flyer: 13,
    runner: 12,
    brute: 9,
    caster: 7,
    support: 4,
    elite: 2,
    interval: 0.44,
    maxAlive: 27,
    hpMul: 4.4,
    dmgMul: 1.82,
    speedMul: 1.14,
  }),
  wave(12, {
    subtitle: 'Элитная охота',
    ground: 30,
    flyer: 14,
    runner: 14,
    brute: 10,
    caster: 8,
    support: 4,
    elite: 3,
    interval: 0.42,
    maxAlive: 28,
    hpMul: 4.85,
    dmgMul: 1.94,
    speedMul: 1.16,
  }),
  wave(13, {
    subtitle: 'Хаос пожирает сам себя',
    ground: 32,
    flyer: 15,
    runner: 16,
    brute: 12,
    caster: 9,
    support: 5,
    elite: 4,
    interval: 0.4,
    maxAlive: 29,
    hpMul: 5.35,
    dmgMul: 2.06,
    speedMul: 1.18,
  }),
  wave(14, {
    subtitle: 'Последняя линия обороны',
    ground: 34,
    flyer: 16,
    runner: 18,
    brute: 14,
    caster: 10,
    support: 5,
    elite: 5,
    interval: 0.38,
    maxAlive: 30,
    hpMul: 5.9,
    dmgMul: 2.2,
    speedMul: 1.2,
  }),
  wave(15, {
    subtitle: 'Финал: Абсолютный Владыка Хаоса',
    ground: 0,
    flyer: 0,
    support: 2,
    interval: 2.2,
    maxAlive: 10,
    hpMul: 6.4,
    dmgMul: 2.35,
    speedMul: 1.22,
    boss: BOSS_IDS.chaoslord,
    bossDelay: 1.0,
    bossHpMul: 1.35,
    finalBoss: true,
  }),
];

export const FINAL_WAVE = WAVES.length;

function bossForEndless(n) {
  if (n % 15 === 0) return BOSS_IDS.chaoslord;
  if (n % 10 === 0) return BOSS_IDS.chaoslord;
  if (n % 5 === 0) return Math.floor(n / 5) % 2 === 0 ? BOSS_IDS.weaver : BOSS_IDS.butcher;
  return undefined;
}

export function bossName(bossId) {
  if (bossId === BOSS_IDS.butcher) return 'Мясник Бездны';
  if (bossId === BOSS_IDS.weaver) return 'Ткач Бездны';
  if (bossId === BOSS_IDS.chaoslord) return 'Владыка Хаоса';
  return 'Босс';
}

export function bossLabel(bossId, wave = 0) {
  if (bossId === BOSS_IDS.chaoslord) return wave % 15 === 0 ? 'Абсолютный финал' : 'Особо сложный босс';
  if (bossId === BOSS_IDS.weaver) return 'Мини-босс';
  return 'Мини-босс';
}

// Бесконечная волна n > 15. Сложность растёт плавно и упирается в пределы.
export function getEndlessWave(n) {
  if (!Number.isInteger(n) || n < 1) return undefined;
  if (n <= WAVES.length) return WAVES[n - 1];

  const t = n - WAVES.length;
  const boss = bossForEndless(n);
  const isBossWave = !!boss;
  const isMajor = n % 10 === 0 || n % 15 === 0;

  const hpMul = Math.min(ENDLESS_LIMITS.maxHpMul, 6.4 * (1 + 0.12 * t));
  const dmgMul = Math.min(ENDLESS_LIMITS.maxDmgMul, 2.35 + 0.035 * t);
  const speedMul = Math.min(ENDLESS_LIMITS.maxSpeedMul, 1.22 + 0.006 * t);
  const xpMul = Math.min(ENDLESS_LIMITS.maxXpMul, 1 + 0.055 * t);

  let counts;
  let interval;
  let maxAlive;
  let subtitle;
  let bossHpMul;

  if (isBossWave) {
    const major = isMajor;
    counts = major ? { support: 2 } : { ground: Math.min(10, 4 + Math.floor(t / 6)), caster: 2 };
    interval = major ? 1.4 : 1.9;
    maxAlive = major ? 14 : 16;
    bossHpMul = Math.min(
      ENDLESS_LIMITS.maxBossHpMul,
      (boss === BOSS_IDS.chaoslord ? 1.25 : 1) * (1 + 0.2 * t)
    );
    subtitle = `${bossName(boss)}: бесконечное испытание (волна ${n})`;
  } else {
    const g = Math.min(38, 30 + Math.floor(t * 0.5));
    const f = Math.min(20, 14 + Math.floor(t * 0.25));
    const r = Math.min(24, 12 + Math.floor(t * 0.4));
    const b = Math.min(16, 8 + Math.floor(t * 0.22));
    const c = Math.min(14, 7 + Math.floor(t * 0.2));
    const s = Math.min(7, 3 + Math.floor(t * 0.08));
    const e = Math.min(8, 2 + Math.floor(t * 0.1));
    counts = { ground: g, flyer: f, runner: r, brute: b, caster: c, support: s, elite: e };
    interval = Math.max(0.28, 0.38 - 0.002 * t);
    maxAlive = Math.min(ENDLESS_LIMITS.maxAlive, 24 + Math.floor(t * 0.12));
    subtitle = 'Бесконечная орда не отступает';
  }

  return {
    wave: n,
    title: `Волна ${n}`,
    subtitle,
    ...counts,
    interval,
    maxAlive,
    hpMul,
    dmgMul,
    speedMul,
    xpMul,
    boss,
    bossDelay: boss ? 0.9 : undefined,
    bossHpMul,
    finalBoss: n % 15 === 0,
    endless: true,
  };
}

// Определение волны с учётом режима. Classic/Chaos ограничены волнами 1–15.
// Второй аргумент поддерживает и строковый режим, и старое boolean-значение.
export function getWaveDefinition(n, modeOrEndless = 'classic') {
  if (!Number.isInteger(n) || n < 1) return undefined;
  const endless = modeOrEndless === true || modeOrEndless === 'endless';
  if (n <= WAVES.length) return WAVES[n - 1];
  if (!endless) return undefined;
  return getEndlessWave(n);
}

// Информация о ближайшем боссе для HUD.
export function getUpcomingBoss(wave, mode = 'classic') {
  if (mode === 'endless') {
    let next = Math.floor(Math.max(0, wave) / 5) * 5 + 5;
    if (!Number.isFinite(next) || next <= wave) next = wave + 5;
    const bossId = bossForEndless(next) || BOSS_IDS.butcher;
    return { wave: next, bossId, name: bossName(bossId), label: bossLabel(bossId, next) };
  }
  if (wave < 5) return { wave: 5, bossId: BOSS_IDS.butcher, name: bossName(BOSS_IDS.butcher), label: 'Мини-босс' };
  if (wave < 10) return { wave: 10, bossId: BOSS_IDS.weaver, name: bossName(BOSS_IDS.weaver), label: 'Мини-босс' };
  if (wave < 15) return { wave: 15, bossId: BOSS_IDS.chaoslord, name: bossName(BOSS_IDS.chaoslord), label: 'Финальный босс' };
  return null;
}

export class WaveManager {
  constructor(game) {
    this.game = game;
    this.mode = 'classic';
    this.reset();
  }

  reset() {
    this.wave = 0;
    this.def = null;
    this.phase = 'idle';
    this.queue = Object.fromEntries(ENEMY_KINDS.map((k) => [k, 0]));
    this.spawnTimer = 0;
    this.spawned = Object.fromEntries(ENEMY_KINDS.map((k) => [k, 0]));
    this.bossSpawned = false;
    this.bossDelay = 0;
    this.totalToSpawn = 0;
    this.killedInWave = 0;
  }

  startWave(n, modeOrEndless = this.mode) {
    const mode = typeof modeOrEndless === 'string' ? modeOrEndless : modeOrEndless ? 'endless' : 'classic';
    const def = getWaveDefinition(n, mode);
    if (!def) throw new Error(`Unknown wave: ${n}`);
    this.mode = mode;
    this.wave = n;
    this.def = def;
    this.phase = 'active';
    this.queue = Object.fromEntries(ENEMY_KINDS.map((k) => [k, Math.max(0, def[k] || 0)]));
    this.spawnTimer = 0.55;
    this.spawned = Object.fromEntries(ENEMY_KINDS.map((k) => [k, 0]));
    this.bossSpawned = !def.boss;
    this.bossDelay = def.bossDelay ?? 1.0;
    this.totalToSpawn = this.pendingTotal() + (def.boss ? 1 : 0);
    this.killedInWave = 0;
    return def;
  }

  stop() {
    this.phase = 'idle';
    this.queue = Object.fromEntries(ENEMY_KINDS.map((k) => [k, 0]));
  }

  pendingTotal() {
    return ENEMY_KINDS.reduce((sum, k) => sum + (this.queue[k] || 0), 0);
  }

  hasPendingSpawns() {
    return this.pendingTotal() > 0 || !this.bossSpawned;
  }

  pendingCount() {
    return this.pendingTotal() + (this.bossSpawned ? 0 : 1);
  }

  remaining(game) {
    return game.enemies.length + this.pendingCount();
  }

  update(dt, game) {
    if (this.phase !== 'active') return;
    const def = this.def;

    if (!this.bossSpawned) {
      this.bossDelay -= dt;
      if (this.bossDelay <= 0) {
        game.spawnBoss(def.boss, def);
        this.bossSpawned = true;
        this.spawnTimer = Math.max(this.spawnTimer, 1.1);
      }
    }

    this.spawnTimer -= dt;
    if (this.spawnTimer > 0) return;

    const pending = this.pendingTotal();
    if (pending <= 0) return;

    const cap = Math.min(def.maxAlive || 20, GAME.maxEnemies);
    if (game.enemies.length >= cap) {
      this.spawnTimer = 0.25;
      return;
    }

    if (Math.random() < 0.1) {
      this.spawnTimer = rand(0.3, 0.65);
      return;
    }

    // Выбираем тип с остатком, чередуя, чтобы волна не была монотонной.
    const available = ENEMY_KINDS.filter((k) => (this.queue[k] || 0) > 0);
    let kind = available[Math.floor(Math.random() * available.length)];
    if (available.length > 1) {
      const leastSpawned = available.reduce((a, b) =>
        (this.spawned[a] || 0) <= (this.spawned[b] || 0) ? a : b
      );
      if (Math.random() < 0.45) kind = leastSpawned;
    }

    this.queue[kind]--;
    this.spawned[kind] = (this.spawned[kind] || 0) + 1;
    game.spawnEnemy(kind, def);
    let intervalMul = typeof game.spawnIntervalMultiplier === 'function' ? game.spawnIntervalMultiplier() : 1;
    if (!Number.isFinite(intervalMul) || intervalMul <= 0) intervalMul = 1;
    intervalMul = Math.min(3, Math.max(0.3, intervalMul));
    this.spawnTimer = def.interval * rand(0.72, 1.15) * intervalMul;
  }
}

export function getWaveLabel(wave, mode = 'classic') {
  const def = getWaveDefinition(wave, mode);
  if (!def) return `Волна ${wave}`;
  return def.boss ? `${def.title} · Босс` : def.title;
}

export function getWaveBannerTitles(def) {
  if (def.boss === BOSS_IDS.butcher) {
    return {
      title: 'МИНИ-БОСС',
      subtitle: def.endless ? `Мясник Бездны · волна ${def.wave}` : 'Мясник Бездны выходит на арену',
    };
  }
  if (def.boss === BOSS_IDS.weaver) {
    return {
      title: 'ТКАЧ БЕЗДНЫ',
      subtitle: def.endless ? `Мини-босс · волна ${def.wave}` : 'Нити Хаоса плетут смерть',
    };
  }
  if (def.boss === BOSS_IDS.chaoslord) {
    return {
      title: def.finalBoss ? 'АБСОЛЮТНЫЙ ВЛАДЫКА' : 'ВЛАДЫКА ХАОСА',
      subtitle: def.endless ? `Особо сложный босс · волна ${def.wave}` : 'Финал: Хаос обнажает истинное лицо',
    };
  }
  return { title: def.title.toUpperCase(), subtitle: def.subtitle };
}

export const _internal = { bossForEndless };
