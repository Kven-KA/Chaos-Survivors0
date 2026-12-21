// Волны: данные и контроллер появления врагов.
// Волны 1–10 с нарастающей сложностью, мини-босс на 5-й и главный босс на 10-й.

import { rand, randInt } from '../core/utils.js';
import { BOSS_IDS, ENDLESS_LIMITS } from './config.js';

export const WAVES = [
  {
    wave: 1,
    title: 'Волна 1',
    subtitle: 'Голодные твари выходят из тьмы',
    ground: 12,
    flyer: 0,
    interval: 0.8,
    maxAlive: 8,
    hpMul: 1.0,
    dmgMul: 1.0,
    speedMul: 1.0,
  },
  {
    wave: 2,
    title: 'Волна 2',
    subtitle: 'В небе появились Плакальщики',
    ground: 12,
    flyer: 5,
    interval: 0.8,
    maxAlive: 11,
    hpMul: 1.08,
    dmgMul: 1.02,
    speedMul: 1.0,
  },
  {
    wave: 3,
    title: 'Волна 3',
    subtitle: 'Орда растёт',
    ground: 16,
    flyer: 7,
    interval: 0.7,
    maxAlive: 14,
    hpMul: 1.45,
    dmgMul: 1.14,
    speedMul: 1.02,
  },
  {
    wave: 4,
    title: 'Волна 4',
    subtitle: 'Тьма сгущается',
    ground: 20,
    flyer: 8,
    interval: 0.65,
    maxAlive: 16,
    hpMul: 1.9,
    dmgMul: 1.26,
    speedMul: 1.04,
  },
  {
    wave: 5,
    title: 'Волна 5',
    subtitle: 'Мини-босс: Мясник Бездны',
    ground: 6,
    flyer: 0,
    interval: 2.4,
    maxAlive: 9,
    hpMul: 2.2,
    dmgMul: 1.3,
    speedMul: 1.06,
    boss: BOSS_IDS.butcher,
    bossDelay: 1.1,
  },
  {
    wave: 6,
    title: 'Волна 6',
    subtitle: 'Арена кипит яростью',
    ground: 24,
    flyer: 10,
    interval: 0.6,
    maxAlive: 18,
    hpMul: 2.6,
    dmgMul: 1.42,
    speedMul: 1.07,
  },
  {
    wave: 7,
    title: 'Волна 7',
    subtitle: 'Стая Плакальщиков',
    ground: 28,
    flyer: 13,
    interval: 0.55,
    maxAlive: 20,
    hpMul: 3.1,
    dmgMul: 1.54,
    speedMul: 1.09,
  },
  {
    wave: 8,
    title: 'Волна 8',
    subtitle: 'Земля дрожит от шагов',
    ground: 32,
    flyer: 14,
    interval: 0.5,
    maxAlive: 22,
    hpMul: 3.4,
    dmgMul: 1.6,
    speedMul: 1.11,
  },
  {
    wave: 9,
    title: 'Волна 9',
    subtitle: 'Последний натиск орды',
    ground: 36,
    flyer: 16,
    interval: 0.45,
    maxAlive: 24,
    hpMul: 3.9,
    dmgMul: 1.72,
    speedMul: 1.13,
  },
  {
    wave: 10,
    title: 'Волна 10',
    subtitle: 'Владыка Хаоса пробуждается',
    ground: 0,
    flyer: 0,
    interval: 1.2,
    maxAlive: 12,
    hpMul: 4.5,
    dmgMul: 1.6,
    speedMul: 1.15,
    boss: BOSS_IDS.chaoslord,
    bossDelay: 0.8,
  },
];

export const FINAL_WAVE = WAVES.length;

// Бесконечная волна n > 10. Сложность растёт плавно и упирается в пределы,
// чтобы даже на очень высоких волнах значения оставались конечными и играбельными.
export function getEndlessWave(n) {
  if (!Number.isInteger(n) || n < 1) return undefined;
  if (n <= WAVES.length) return WAVES[n - 1];

  const t = n - WAVES.length; // 1 для волны 11
  const isMajorBoss = n % 10 === 0;
  const isBossWave = n % 5 === 0;

  const hpMul = Math.min(ENDLESS_LIMITS.maxHpMul, 4.5 * (1 + 0.13 * t));
  const dmgMul = Math.min(ENDLESS_LIMITS.maxDmgMul, 1.6 + 0.045 * t);
  const speedMul = Math.min(ENDLESS_LIMITS.maxSpeedMul, 1.15 + 0.008 * t);
  const xpMul = Math.min(ENDLESS_LIMITS.maxXpMul, 1 + 0.06 * t);

  let ground;
  let flyer;
  let interval;
  let maxAlive;
  let boss;
  let bossDelay;
  let bossHpMul;
  let subtitle;

  if (isMajorBoss) {
    // Каждые 10 волн — особо сложный босс (Владыка Хаоса).
    boss = BOSS_IDS.chaoslord;
    bossDelay = 0.8;
    ground = 0;
    flyer = 0;
    interval = 1.2;
    maxAlive = 12;
    bossHpMul = Math.min(ENDLESS_LIMITS.maxBossHpMul, 1 + 0.22 * t);
    subtitle = `Владыка Хаоса: бесконечное испытание (волна ${n})`;
  } else if (isBossWave) {
    // Каждые 5 волн — усиленное испытание с мини-боссом.
    boss = BOSS_IDS.butcher;
    bossDelay = 1.0;
    ground = Math.min(10, 4 + Math.floor(t / 5));
    flyer = 0;
    interval = 2.0;
    maxAlive = Math.min(12, 8 + Math.floor(t / 5));
    bossHpMul = Math.min(ENDLESS_LIMITS.maxBossHpMul, 1 + 0.28 * t);
    subtitle = `Испытание: Мясник Бездны (волна ${n})`;
  } else {
    ground = Math.min(36, 12 + Math.floor(t * 1.4));
    flyer = Math.min(16, 4 + Math.floor(t * 0.7));
    interval = Math.max(0.3, 0.62 - 0.01 * t);
    maxAlive = Math.min(ENDLESS_LIMITS.maxAlive, 14 + Math.floor(t * 0.7));
    subtitle = 'Бесконечная орда не отступает';
  }

  return {
    wave: n,
    title: `Волна ${n}`,
    subtitle,
    ground,
    flyer,
    interval,
    maxAlive,
    hpMul,
    dmgMul,
    speedMul,
    xpMul,
    boss,
    bossDelay,
    bossHpMul,
    endless: true,
  };
}

// Определение волны с учётом режима. Classic ограничен волнами 1–10.
export function getWaveDefinition(n, endless = false) {
  if (!Number.isInteger(n) || n < 1) return undefined;
  if (n <= WAVES.length) return WAVES[n - 1];
  if (!endless) return undefined;
  return getEndlessWave(n);
}

// Информация о ближайшем боссе для HUD.
export function getUpcomingBoss(wave, mode = 'classic') {
  if (mode === 'endless') {
    let next = Math.floor(Math.max(0, wave) / 5) * 5 + 5;
    if (!Number.isFinite(next) || next <= wave) next = wave + 5;
    const bossId = next % 10 === 0 ? BOSS_IDS.chaoslord : BOSS_IDS.butcher;
    return {
      wave: next,
      bossId,
      name: bossId === BOSS_IDS.chaoslord ? 'Владыка Хаоса' : 'Мясник Бездны',
      label: bossId === BOSS_IDS.chaoslord ? 'Особо сложный босс' : 'Босс-испытание',
    };
  }
  if (wave < 5) {
    return { wave: 5, bossId: BOSS_IDS.butcher, name: 'Мясник Бездны', label: 'Мини-босс' };
  }
  if (wave < 10) {
    return { wave: 10, bossId: BOSS_IDS.chaoslord, name: 'Владыка Хаоса', label: 'Финальный босс' };
  }
  return null;
}

export class WaveManager {
  constructor(game) {
    this.game = game;
    this.endless = false;
    this.reset();
  }

  reset() {
    this.wave = 0;
    this.def = null;
    this.phase = 'idle';
    this.queue = { ground: 0, flyer: 0 };
    this.spawnTimer = 0;
    this.spawnedGround = 0;
    this.spawnedFlyer = 0;
    this.bossSpawned = false;
    this.bossDelay = 0;
    this.totalToSpawn = 0;
    this.killedInWave = 0;
  }

  startWave(n, endless = this.endless) {
    const def = getWaveDefinition(n, endless);
    if (!def) throw new Error(`Unknown wave: ${n}`);
    this.endless = !!endless;
    this.wave = n;
    this.def = def;
    this.phase = 'active';
    this.queue = { ground: def.ground || 0, flyer: def.flyer || 0 };
    this.spawnTimer = 0.55;
    this.spawnedGround = 0;
    this.spawnedFlyer = 0;
    this.bossSpawned = !def.boss;
    this.bossDelay = def.bossDelay ?? 1.0;
    this.totalToSpawn = this.queue.ground + this.queue.flyer + (def.boss ? 1 : 0);
    this.killedInWave = 0;
    return def;
  }

  stop() {
    this.phase = 'idle';
    this.queue = { ground: 0, flyer: 0 };
  }

  hasPendingSpawns() {
    return this.queue.ground > 0 || this.queue.flyer > 0 || !this.bossSpawned;
  }

  pendingCount() {
    return this.queue.ground + this.queue.flyer + (this.bossSpawned ? 0 : 1);
  }

  // Сколько врагов ещё предстоит убить (живые + очередь).
  remaining(game) {
    return game.enemies.length + this.queue.ground + this.queue.flyer + (this.bossSpawned ? 0 : 1);
  }

  update(dt, game) {
    if (this.phase !== 'active') return;
    const def = this.def;

    // Появление босса с задержкой, чтобы игрок услышал баннер.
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

    const pending = this.queue.ground + this.queue.flyer;
    if (pending <= 0) return;

    const cap = def.maxAlive;
    if (game.enemies.length >= cap) {
      this.spawnTimer = 0.25;
      return;
    }

    // Немного разнообразия: иногда берём паузу, чтобы орда не появлялась строем.
    if (Math.random() < 0.12) {
      this.spawnTimer = rand(0.35, 0.7);
      return;
    }

    let kind = 'ground';
    if (this.queue.ground <= 0) kind = 'flyer';
    else if (this.queue.flyer <= 0) kind = 'ground';
    else if (this.spawnedGround < 2) kind = 'ground';
    else {
      const total = this.queue.ground + this.queue.flyer;
      kind = Math.random() < this.queue.flyer / total ? 'flyer' : 'ground';
    }

    if (kind === 'ground') {
      this.queue.ground--;
      this.spawnedGround++;
    } else {
      this.queue.flyer--;
      this.spawnedFlyer++;
    }

    game.spawnEnemy(kind, def);
    this.spawnTimer = def.interval * rand(0.72, 1.15);
  }
}

// Вспомогательные данные для HUD.
export function getWaveLabel(wave) {
  const def = WAVES[wave - 1];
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
  if (def.boss === BOSS_IDS.chaoslord) {
    return {
      title: 'ВЛАДЫКА ХАОСА',
      subtitle: def.endless ? `Особо сложный босс · волна ${def.wave}` : 'Финальное испытание',
    };
  }
  return { title: def.title.toUpperCase(), subtitle: def.subtitle };
}

// Экспорт для тестов/отладки.
export const _internal = { randInt };
