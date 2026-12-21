// Баланс и общие константы игры.

export const WORLD = {
  w: 1800,
  h: 1350,
  // Игровая зона (внутри декоративных стен арены).
  pad: 78,
};

export const BOUNDS = {
  minX: WORLD.pad,
  maxX: WORLD.w - WORLD.pad,
  minY: WORLD.pad,
  maxY: WORLD.h - WORLD.pad,
};

export const GAME = {
  totalWaves: 10,
  upgradeWaves: [2, 4, 6, 8],
  upgradeChoices: 3,

  // Игрок
  playerHitIFrames: 0.55,
  levelUpHeal: 9,
  levelUpMaxHp: 9,
  xpBase: 55,
  xpStep: 38,

  // Орбы опыта
  orbMagnetRadius: 190,
  orbCollectRadius: 26,
  orbAutoCollectAfter: 12,
  orbMaxSpeed: 900,

  // Между волнами
  waveStartDelay: 1.6,
  postWaveDelay: 1.1,
  victoryDelay: 1.8,
  nextWaveDelay: 2.0,

  // Ограничения сущностей
  maxParticles: 700,

  // Камера
  minZoom: 0.72,
  maxZoom: 1.6,
};

export const BOSS_IDS = {
  butcher: 'butcher',
  chaoslord: 'chaoslord',
};

// Разумные пределы характеристик, чтобы бесконечная прокачка не ломала баланс
// и не приводила к Infinity/NaN на очень высоких уровнях.
export const STAT_CAPS = {
  maxHp: 50000,
  damage: 12000,
  speed: 520,
  attackSpeed: 12,
  archerRange: 1500,
  swordsmanRange: 420,
  arc: (200 * Math.PI) / 180,
  projectileSpeed: 1800,
  healingPower: 3,
  damageReduction: 0.5,
};

// Пределы бесконечных волн.
export const ENDLESS_LIMITS = {
  maxAlive: 26,
  maxHpMul: 80,
  maxDmgMul: 4.5,
  maxSpeedMul: 1.6,
  maxBossHpMul: 25,
  maxXpMul: 4,
};
