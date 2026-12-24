// Баланс и общие константы игры Chaos Survivors 2.0.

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

export const MODES = ['classic', 'endless', 'chaos'];

export const GAME = {
  totalWaves: 15,
  // Classic/Chaos: гарантированные этапы улучшений.
  upgradeWaves: [2, 4, 6, 8, 10, 12, 14],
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
  maxEnemies: 48,
  maxOrbs: 460,

  // Камера
  minZoom: 0.72,
  maxZoom: 1.6,

  // Chaos Mode
  chaosFirstEventDelay: 22,
  chaosEventInterval: 34,
  chaosEventMinGap: 16,
};

export const BOSS_IDS = {
  butcher: 'butcher',
  weaver: 'weaver',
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
  guardianRange: 460,
  mageRange: 1250,
  assassinRange: 320,
  supportRange: 420,
  arc: (210 * Math.PI) / 180,
  projectileSpeed: 1800,
  healingPower: 3,
  damageReduction: 0.65,
  regen: 40,
  splash: 260,
  thorns: 0.8,
  shield: 5000,
  critChance: 0.65,
  critMul: 4,
  lifesteal: 80,
  // 2.1: ресурсы и защитные/мобильные характеристики
  maxMana: 600,
  manaRegen: 60,
  manaCostMul: 0.35,
  sphereArea: 260,
  dodgeChance: 0.45,
  slowResist: 0.75,
  executeBonus: 1.5,
};

// ============================================================ МАГ 2.1
// Сфера — постоянный управляемый объект. Она не летит вперёд как снаряд,
// а плавно следует за точкой прицела в пределах range от игрока и периодически
// наносит урон врагам в небольшой области вокруг себя.
export const MAGE_SPECS = ['fire', 'electric', 'earth'];

export const MAGE = {
  base: {
    // Радиус самой сферы и радиус урона вокруг неё (до множителей стихии).
    radius: 17,
    attackRadius: 62,
    followSpeed: 640,
    // Доля дальности, на которую сфера по умолчанию стремится без прицела.
    idleDistanceFactor: 0.55,
    // Ограничение числа цепных молний и длительность стана.
    maxChainTargets: 6,
    chainRange: 210,
    maxBurnStacks: 1,
  },
  neutral: {
    id: 'neutral',
    name: 'Чистая сфера',
    color: '#7dd3fc',
    rgb: '125, 211, 252',
    damageMul: 1,
    areaMul: 1,
    bossMul: 1,
    tickMul: 1,
  },
  fire: {
    id: 'fire',
    name: 'Огонь',
    color: '#fb923c',
    rgb: '251, 146, 60',
    damageMul: 1.38,
    areaMul: 1.16,
    bossMul: 1.28,
    tickMul: 1,
    burnDamage: 3,
    burnDuration: 2.4,
    burnTickInterval: 0.55,
    controlMul: 0,
  },
  electric: {
    id: 'electric',
    name: 'Электричество',
    color: '#38bdf8',
    rgb: '56, 189, 248',
    damageMul: 0.86,
    areaMul: 0.94,
    bossMul: 0.95,
    tickMul: 1.06,
    stun: 0.3,
    chainCount: 2,
    chainRange: 210,
    chainFalloff: 0.68,
    empoweredChainBonus: 2,
    controlMul: 1,
  },
  earth: {
    id: 'earth',
    name: 'Земля',
    color: '#a3e635',
    rgb: '163, 230, 53',
    damageMul: 0.9,
    areaMul: 1.02,
    bossMul: 0.95,
    tickMul: 1,
    hpMul: 1.2,
    damageReduction: 0.1,
    slowMul: 0.66,
    slowDuration: 1.5,
    stun: 0.18,
    shieldPerPulse: 6,
    controlMul: 1,
  },
  empowered: {
    // Множители при удержании способности (тратит ману).
    radiusMul: 1.55,
    areaMul: 1.5,
    damageMul: 1.32,
    drainPerSecond: 24,
  },
};

// Пределы бесконечных волн.
export const ENDLESS_LIMITS = {
  maxAlive: 34,
  maxHpMul: 80,
  maxDmgMul: 4.5,
  maxSpeedMul: 1.6,
  maxBossHpMul: 25,
  maxXpMul: 4,
};

// Настройки сетевой игры. Сервер валидирует входные данные и владеет
// жизненным циклом комнаты/волны; симуляция боя — host-authoritative.
export const NETWORK = {
  tickRate: 20,
  maxPlayers: 4,
  roomCodeLength: 5,
  maxRoomAgeMs: 1000 * 60 * 60 * 6,
  maxInputSpeed: 900,
  maxSnapshotEnemies: 60,
  maxNameLength: 18,
  inputRatePerSecond: 40,
  snapshotRatePerSecond: 30,
};

// Chaos Prompt AI: только сервер обращается к провайдерам. Клиент получает
// уже провалидированное событие и никогда не исполняет произвольный код.
export const CHAOS_AI = {
  defaultDuration: 18,
  minDuration: 6,
  maxDuration: 30,
  minWarning: 1.2,
  maxWarning: 3,
  maxPromptLength: 600,
};
