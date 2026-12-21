// Описание игровых классов. Каждый класс имеет собственные характеристики,
// механику атаки и пул улучшений (см. upgrades.js).

export const CLASS_LIST = ['archer', 'swordsman'];

export const CLASSES = {
  archer: {
    id: 'archer',
    name: 'Лучник',
    epithet: 'Страж Сумеречного Леса',
    role: 'Дальний бой',
    color: '#5eead4',
    colorDark: '#115e59',
    glow: 'rgba(94, 234, 212, 0.55)',
    // Лучник хрупкий, но быстро набирает здоровье с уровнями.
    hpPerLevel: 11,
    healPerLevel: 11,
    description:
      'Охотится на врагов с безопасной дистанции. Стреляет стрелами в сторону прицела — держи врагов на расстоянии и не подпускай к себе.',
    attackText: 'Выстрел стрелой · 1 цель · дальний бой',
    base: {
      maxHp: 120,
      speed: 252,
      damage: 24,
      attackSpeed: 2.7,
      range: 640,
      radius: 17,
      projectileSpeed: 900,
    },
    rating: { hp: 1, speed: 3, damage: 2, attackSpeed: 3, range: 5 },
  },

  swordsman: {
    id: 'swordsman',
    name: 'Мечник',
    epithet: 'Павший стражник Цитадели',
    role: 'Ближний бой',
    color: '#fbbf24',
    colorDark: '#92400e',
    glow: 'rgba(251, 191, 36, 0.55)',
    hpPerLevel: 9,
    healPerLevel: 9,
    description:
      'Сокрушает врагов широким взмахом клинка. Удар задевает всех противников в секторе перед собой, отбрасывает их и позволяет пробиваться сквозь толпу.',
    attackText: 'Взмах клинка · сектор 130° · все цели в зоне',
    base: {
      maxHp: 160,
      speed: 230,
      damage: 42,
      attackSpeed: 1.65,
      range: 124,
      radius: 20,
    },
    rating: { hp: 5, speed: 2, damage: 4, attackSpeed: 2, range: 3 },
  },
};

export function createBasePlayerState(classId) {
  const def = CLASSES[classId];
  if (!def) throw new Error(`Unknown class: ${classId}`);
  const b = def.base;
  return {
    classId,
    maxHp: b.maxHp,
    hp: b.maxHp,
    speed: b.speed,
    damage: b.damage,
    attackSpeed: b.attackSpeed,
    range: b.range,
    radius: b.radius,

    // Лучник
    projectileSpeed: b.projectileSpeed || 0,
    projectiles: 1,
    pierce: 0,
    spread: 0.085,

    // Мечник
    arc: (130 * Math.PI) / 180,
    // Базовая «жажда боя»: 2 HP за убийство; «Жажда крови» усиливает её до 6.
    lifesteal: classId === 'swordsman' ? 2 : 0,
    stunOnHit: 0,
    knockbackMul: 1,
    hasShockwave: false,

    // Общее
    level: 1,
    xp: 0,
    xpToNext: 55,
    healingPower: 1,
    damageReduction: 0,
    mode: 'classic',
    upgradeStacks: {},
    taken: [],
  };
}
