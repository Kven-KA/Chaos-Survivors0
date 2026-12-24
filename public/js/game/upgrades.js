// Система улучшений: восемь общих улучшений (доступны всем классам)
// и три сигнатурных/комбинированных улучшения для каждого класса.
// Пул фильтрует уже взятые одноразовые улучшения; эффекты ограничены
// разумными потолками STAT_CAPS.

import { shuffle } from '../core/utils.js';
import { STAT_CAPS } from './config.js';

const COMMON_UPGRADE_IDS = [
  'damage',
  'speed',
  'vitality',
  'attackSpeed',
  'armor',
  'regen',
  'healing',
  'range',
];

const KNOWN_UPGRADE_IDS = new Set([
  ...COMMON_UPGRADE_IDS,
  // Лучник
  'pierce',
  'doubleShot',
  'stormVolley',
  // Мечник
  'bloodlust',
  'crushing',
  'titanCleave',
  // Маг
  'twinBolt',
  'arcaneOverload',
  'novaBurst',
  // Защитник
  'bulwark',
  'shieldBash',
  'fortress',
  // Убийца
  'deadlyPrecision',
  'shadowDance',
  'executioner',
  // Жрица
  'radiantAura',
  'sanctuary',
  'holyNova',
]);

const SIGNATURE_CLASS = {
  pierce: 'archer',
  doubleShot: 'archer',
  stormVolley: 'archer',
  bloodlust: 'swordsman',
  crushing: 'swordsman',
  titanCleave: 'swordsman',
  twinBolt: 'mage',
  arcaneOverload: 'mage',
  novaBurst: 'mage',
  bulwark: 'guardian',
  shieldBash: 'guardian',
  fortress: 'guardian',
  deadlyPrecision: 'assassin',
  shadowDance: 'assassin',
  executioner: 'assassin',
  radiantAura: 'support',
  sanctuary: 'support',
  holyNova: 'support',
};

function clampNumber(value, min, max, fallback = min) {
  if (!Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

function addStack(p, id) {
  if (!p.upgradeStacks) p.upgradeStacks = {};
  p.upgradeStacks[id] = (p.upgradeStacks[id] || 0) + 1;
}

function makeUpgrade(id, tag, icon, title, desc, apply, opts = {}) {
  return {
    id,
    tag,
    icon,
    tone: opts.tone || 'violet',
    title,
    desc,
    stacks: 0,
    once: !!opts.once,
    signature: !!opts.signature,
    classId: opts.classId || null,
    apply(p) {
      apply(p);
      addStack(p, id);
    },
  };
}

const RANGE_CAPS = {
  archer: STAT_CAPS.archerRange,
  swordsman: STAT_CAPS.swordsmanRange,
  mage: STAT_CAPS.mageRange,
  guardian: STAT_CAPS.guardianRange,
  assassin: STAT_CAPS.assassinRange,
  support: STAT_CAPS.supportRange,
};

const COMMON_TITLES = {
  damage: {
    archer: 'Острые наконечники',
    swordsman: 'Закалённый клинок',
    mage: 'Плотный сгусток',
    guardian: 'Тяжёлый удар',
    assassin: 'Точные лезвия',
    support: 'Кара света',
  },
  speed: {
    archer: 'Лёгкий шаг',
    swordsman: 'Поступь берсерка',
    mage: 'Мерцающий шаг',
    guardian: 'Поступь бастиона',
    assassin: 'Тень ветра',
    support: 'Лёгкая поступь',
  },
  vitality: {
    archer: 'Дыхание леса',
    swordsman: 'Крепость духа',
    mage: 'Хрустальная плоть',
    guardian: 'Каменная стена',
    assassin: 'Воля к жизни',
    support: 'Благодать',
  },
  attackSpeed: {
    archer: 'Быстрый натяг',
    swordsman: 'Ярость клинка',
    mage: 'Ускоренное плетение',
    guardian: 'Разгон щита',
    assassin: 'Танец клинков',
    support: 'Песнь света',
  },
  armor: {
    archer: 'Теневой плащ',
    swordsman: 'Каменная кожа',
    mage: 'Щит из рун',
    guardian: 'Несокрушимость',
    assassin: 'Дымчатая вуаль',
    support: 'Оберег веры',
  },
  regen: {
    archer: 'Лесное дыхание',
    swordsman: 'Боевое восстановление',
    mage: 'Конденсация маны',
    guardian: 'Живучий камень',
    assassin: 'Теневая регенерация',
    support: 'Молитва',
  },
  healing: {
    archer: 'Живительный сок',
    swordsman: 'Второе дыхание',
    mage: 'Эликсир хаоса',
    guardian: 'Обет стойкости',
    assassin: 'Жажда жизни',
    support: 'Свет исцеления',
  },
  range: {
    archer: 'Оперение ветра',
    swordsman: 'Широкий замах',
    mage: 'Дальний полёт',
    guardian: 'Ширина удара',
    assassin: 'Ширина росчерка',
    support: 'Широкий круг',
  },
};

function titleFor(baseId, cls) {
  return COMMON_TITLES[baseId]?.[cls] || baseId;
}

function fmt(n) {
  return Number.isFinite(n) ? Math.round(n).toLocaleString('ru-RU') : '0';
}

function buildRangeUpgrade(cls, player) {
  const cap = RANGE_CAPS[cls] || STAT_CAPS.swordsmanRange;

  if (cls === 'archer') {
    const nextRange = Math.min(cap, player.range * 1.18);
    const nextProj = Math.min(STAT_CAPS.projectileSpeed, (player.projectileSpeed || 0) * 1.08);
    return makeUpgrade(
      'range',
      'Общее',
      '➤',
      titleFor('range', cls),
      `Радиус стрельбы +18% и скорость стрел +8%. Сейчас: ${fmt(player.range)} → ${fmt(nextRange)}.`,
      (p) => {
        p.range = clampNumber(p.range * 1.18, 0, cap, p.range);
        if (p.projectileSpeed > 0) {
          p.projectileSpeed = clampNumber(p.projectileSpeed * 1.08, 0, STAT_CAPS.projectileSpeed, p.projectileSpeed);
        }
      }
    );
  }

  if (cls === 'mage') {
    const nextRange = Math.min(cap, player.range * 1.18);
    return makeUpgrade(
      'range',
      'Общее',
      '➤',
      titleFor('range', cls),
      `Дальность полёта сгустка +18%, скорость снаряда и радиус взрыва +8%. Сейчас: ${fmt(player.range)} → ${fmt(nextRange)}.`,
      (p) => {
        p.range = clampNumber(p.range * 1.18, 0, cap, p.range);
        if (p.projectileSpeed > 0) {
          p.projectileSpeed = clampNumber(p.projectileSpeed * 1.08, 0, STAT_CAPS.projectileSpeed, p.projectileSpeed);
        }
        if (p.splash > 0) {
          p.splash = clampNumber(p.splash * 1.08, 0, STAT_CAPS.splash, p.splash);
        }
      }
    );
  }

  if (cls === 'support') {
    const nextPulse = Math.min(cap, (player.pulse || player.range) * 1.15);
    return makeUpgrade(
      'range',
      'Общее',
      '➤',
      titleFor('range', cls),
      `Радиус волны света +15%. Сейчас: ${fmt(player.pulse || player.range)} → ${fmt(nextPulse)}.`,
      (p) => {
        const key = p.pulse > 0 ? 'pulse' : 'range';
        p[key] = clampNumber(p[key] * 1.15, 0, cap, p[key]);
        if (p.range < p.pulse) p.range = p.pulse;
      }
    );
  }

  // Ближний бой (мечник, защитник, убийца): радиус +15%, сектор +12%.
  const nextRange = Math.min(cap, player.range * 1.15);
  return makeUpgrade(
    'range',
    'Общее',
    '➤',
    titleFor('range', cls),
    `Радиус удара +15%, ширина сектора +12%. Сейчас: ${fmt(player.range)} → ${fmt(nextRange)}.`,
    (p) => {
      p.range = clampNumber(p.range * 1.15, 0, cap, p.range);
      p.arc = clampNumber(p.arc * 1.12, 0, STAT_CAPS.arc, p.arc);
    }
  );
}

function buildCommonUpgrades(cls, player) {
  const list = [];
  const add = (u) => {
    u.stacks = (player.upgradeStacks && player.upgradeStacks[u.id]) || 0;
    list.push(u);
  };

  add(
    makeUpgrade(
      'damage',
      'Общее',
      '⚔',
      titleFor('damage', cls),
      `Урон +20%. Сейчас: ${fmt(player.damage)} → ${fmt(Math.min(STAT_CAPS.damage, player.damage * 1.2))}.`,
      (p) => {
        p.damage = clampNumber(p.damage * 1.2, 0, STAT_CAPS.damage, p.damage);
      }
    )
  );

  add(
    makeUpgrade(
      'speed',
      'Общее',
      '≫',
      titleFor('speed', cls),
      `Скорость передвижения +10%. Сейчас: ${fmt(player.speed)} → ${fmt(Math.min(STAT_CAPS.speed, player.speed * 1.1))}.`,
      (p) => {
        p.speed = clampNumber(p.speed * 1.1, 0, STAT_CAPS.speed, p.speed);
      }
    )
  );

  add(
    makeUpgrade(
      'vitality',
      'Общее',
      '❤',
      titleFor('vitality', cls),
      `Максимальное здоровье +26 и лечение на 26. Сейчас: ${fmt(player.maxHp)} → ${fmt(Math.min(STAT_CAPS.maxHp, player.maxHp + 26))}.`,
      (p) => {
        const before = p.maxHp;
        p.maxHp = clampNumber(p.maxHp + 26, 1, STAT_CAPS.maxHp, p.maxHp);
        const added = p.maxHp - before;
        if (added > 0) {
          if (typeof p.heal === 'function') p.heal(added, { raw: true });
          else p.hp = Math.min(p.maxHp, p.hp + added);
        }
      }
    )
  );

  add(
    makeUpgrade(
      'attackSpeed',
      'Общее',
      '⚡',
      titleFor('attackSpeed', cls),
      `Скорость атаки +15%. Сейчас: ${fmt(player.attackSpeed * 100) / 100} → ${fmt(Math.min(STAT_CAPS.attackSpeed, player.attackSpeed * 1.15) * 100) / 100}.`,
      (p) => {
        p.attackSpeed = clampNumber(p.attackSpeed * 1.15, 0.1, STAT_CAPS.attackSpeed, p.attackSpeed);
      }
    )
  );

  add(
    makeUpgrade(
      'armor',
      'Общее',
      '🛡',
      titleFor('armor', cls),
      `Получаемый урон снижается на 10% (защита). Сейчас: ${Math.round((player.damageReduction || 0) * 100)}%.`,
      (p) => {
        const cur = Number.isFinite(p.damageReduction) ? p.damageReduction : 0;
        p.damageReduction = clampNumber(cur + 0.1, 0, STAT_CAPS.damageReduction, cur);
      }
    )
  );

  add(
    makeUpgrade(
      'regen',
      'Общее',
      '✚',
      titleFor('regen', cls),
      `Восстановление здоровья +0.5 в секунду. Сейчас: ${fmt((player.regen || 0) * 10) / 10}.`,
      (p) => {
        const cur = Number.isFinite(p.regen) ? p.regen : 0;
        p.regen = clampNumber(cur + 0.5, 0, STAT_CAPS.regen, cur);
      }
    )
  );

  add(
    makeUpgrade(
      'healing',
      'Общее',
      '✿',
      titleFor('healing', cls),
      `Сила лечения +0.2. Сейчас: ${Math.round((player.healingPower || 1) * 10) / 10}.`,
      (p) => {
        const cur = Number.isFinite(p.healingPower) ? p.healingPower : 1;
        p.healingPower = clampNumber(cur + 0.2, 0, STAT_CAPS.healingPower, cur);
      }
    )
  );

  add(buildRangeUpgrade(cls, player));

  return list;
}

function buildSignatureUpgrades(cls, player) {
  const list = [];
  const stack = (id) => (player.upgradeStacks && player.upgradeStacks[id]) || 0;
  const push = (id, tag, icon, title, desc, apply) => {
    const u = makeUpgrade(id, tag, icon, title, desc, apply, {
      once: true,
      signature: true,
      classId: cls,
      tone: tag === 'Комбинированное' ? 'gold' : 'violet',
    });
    u.stacks = stack(id);
    list.push(u);
  };

  if (cls === 'archer') {
    push(
      'pierce',
      'Уникальное',
      '☄',
      'Пробивная стрела',
      'Стрелы насквозь пробивают ещё 2 врагов и продолжают лететь дальше.',
      (p) => {
        p.pierce = clampNumber((p.pierce || 0) + 2, 0, 20, p.pierce || 0);
      }
    );
    push(
      'doubleShot',
      'Уникальное',
      '⋔',
      'Двойной залп',
      'Каждая атака выпускает ещё одну стрелу веером. Больше стрел — больше урона по толпе и боссам.',
      (p) => {
        p.projectiles = Math.min(8, (p.projectiles || 1) + 1);
      }
    );
    push(
      'stormVolley',
      'Комбинированное',
      '🌪',
      'Шквал стрел',
      'Комбинация: +1 стрела в залпе и +1 пробитие. Каждый залп превращается в решето для орды.',
      (p) => {
        p.projectiles = Math.min(8, (p.projectiles || 1) + 1);
        p.pierce = clampNumber((p.pierce || 0) + 1, 0, 20, p.pierce || 0);
      }
    );
  } else if (cls === 'swordsman') {
    push(
      'bloodlust',
      'Уникальное',
      '☠',
      'Жажда крови',
      'Каждый убитый враг восстанавливает ещё 4 здоровья.',
      (p) => {
        p.lifesteal = clampNumber((p.lifesteal || 0) + 4, 0, STAT_CAPS.lifesteal, p.lifesteal || 0);
      }
    );
    push(
      'crushing',
      'Уникальное',
      '✹',
      'Сокрушающий удар',
      'Взмах оглушает врагов на 0.7 с и отбрасывает их на 50% сильнее. Появляется ударная волна.',
      (p) => {
        p.stunOnHit = Math.max(p.stunOnHit || 0, 0.7);
        p.knockbackMul = clampNumber((p.knockbackMul || 1) * 1.5, 0, 5, p.knockbackMul || 1);
        p.hasShockwave = true;
      }
    );
    push(
      'titanCleave',
      'Комбинированное',
      '⚔',
      'Разрубающий титан',
      'Комбинация: радиус взмаха +15%, отбрасывание +25% и оглушение 0.35 с.',
      (p) => {
        p.range = clampNumber(p.range * 1.15, 0, STAT_CAPS.swordsmanRange, p.range);
        p.knockbackMul = clampNumber((p.knockbackMul || 1) * 1.25, 0, 5, p.knockbackMul || 1);
        p.stunOnHit = Math.max(p.stunOnHit || 0, 0.35);
      }
    );
  } else if (cls === 'mage') {
    push(
      'twinBolt',
      'Уникальное',
      '✦',
      'Двойной сгусток',
      'Каждая атака выпускает ещё один сгусток веером.',
      (p) => {
        p.projectiles = Math.min(8, (p.projectiles || 1) + 1);
      }
    );
    push(
      'arcaneOverload',
      'Уникальное',
      '✹',
      'Перегрузка взрыва',
      'Радиус взрыва +45% (не ниже 40) и урон +10%.',
      (p) => {
        const splash = Number.isFinite(p.splash) ? p.splash : 0;
        p.splash = clampNumber(splash * 1.45, 40, STAT_CAPS.splash, Math.max(40, splash));
        p.damage = clampNumber((Number.isFinite(p.damage) ? p.damage : 0) * 1.1, 0, STAT_CAPS.damage, p.damage);
      }
    );
    push(
      'novaBurst',
      'Комбинированное',
      '✺',
      'Вспышка новой',
      'Комбинация: +1 сгусток, +20% скорости снаряда и +25% радиуса взрыва.',
      (p) => {
        p.projectiles = Math.min(8, (p.projectiles || 1) + 1);
        if (Number.isFinite(p.projectileSpeed) && p.projectileSpeed > 0) {
          p.projectileSpeed = clampNumber(p.projectileSpeed * 1.2, 0, STAT_CAPS.projectileSpeed, p.projectileSpeed);
        }
        const splash = Number.isFinite(p.splash) ? p.splash : 0;
        p.splash = clampNumber(splash * 1.25, 0, STAT_CAPS.splash, splash);
      }
    );
  } else if (cls === 'guardian') {
    push(
      'bulwark',
      'Уникальное',
      '⛨',
      'Несокрушимый щит',
      'Получаемый урон −10% и щит на 35 единиц, поглощающий урон до здоровья.',
      (p) => {
        const dr = Number.isFinite(p.damageReduction) ? p.damageReduction : 0;
        p.damageReduction = clampNumber(dr + 0.1, 0, STAT_CAPS.damageReduction, dr);
        p.shield = clampNumber((Number.isFinite(p.shield) ? p.shield : 0) + 35, 0, STAT_CAPS.shield, 0);
      }
    );
    push(
      'shieldBash',
      'Уникальное',
      '✹',
      'Таранный удар',
      'Удар щитом оглушает врагов на 0.55 с, отбрасывает на 40% сильнее и создаёт ударную волну.',
      (p) => {
        p.stunOnHit = Math.max(p.stunOnHit || 0, 0.55);
        p.knockbackMul = clampNumber((p.knockbackMul || 1) * 1.4, 0, 5, p.knockbackMul || 1);
        p.hasShockwave = true;
      }
    );
    push(
      'fortress',
      'Комбинированное',
      '🏰',
      'Живая крепость',
      'Комбинация: +15% к максимальному здоровью, +40 щита и шипы (возврат 20% урона атакующему).',
      (p) => {
        const before = p.maxHp;
        p.maxHp = clampNumber(p.maxHp * 1.15, 1, STAT_CAPS.maxHp, p.maxHp);
        const added = p.maxHp - before;
        if (added > 0) {
          if (typeof p.heal === 'function') p.heal(added, { raw: true });
          else p.hp = Math.min(p.maxHp, p.hp + added);
        }
        p.shield = clampNumber((Number.isFinite(p.shield) ? p.shield : 0) + 40, 0, STAT_CAPS.shield, 0);
        const thorns = Number.isFinite(p.thorns) ? p.thorns : 0;
        p.thorns = clampNumber(thorns + 0.2, 0, STAT_CAPS.thorns, thorns);
      }
    );
  } else if (cls === 'assassin') {
    push(
      'deadlyPrecision',
      'Уникальное',
      '✧',
      'Смертоносная точность',
      'Шанс критического удара +16%, критический урон +0.5×.',
      (p) => {
        const cc = Number.isFinite(p.critChance) ? p.critChance : 0;
        p.critChance = clampNumber(cc + 0.16, 0, STAT_CAPS.critChance, cc);
        const cm = Number.isFinite(p.critMul) ? p.critMul : 2;
        p.critMul = clampNumber(cm + 0.5, 1, STAT_CAPS.critMul, cm);
      }
    );
    push(
      'shadowDance',
      'Уникальное',
      '≫',
      'Танец теней',
      'Скорость +12%, скорость атаки +10% и +2 здоровья за убийство.',
      (p) => {
        p.speed = clampNumber(p.speed * 1.12, 0, STAT_CAPS.speed, p.speed);
        p.attackSpeed = clampNumber(p.attackSpeed * 1.1, 0.1, STAT_CAPS.attackSpeed, p.attackSpeed);
        p.lifesteal = clampNumber((p.lifesteal || 0) + 2, 0, STAT_CAPS.lifesteal, p.lifesteal || 0);
      }
    );
    push(
      'executioner',
      'Комбинированное',
      '☠',
      'Палач',
      'Комбинация: +15% крит-шанса, +0.4× крит-урона и +3 здоровья за убийство.',
      (p) => {
        const cc = Number.isFinite(p.critChance) ? p.critChance : 0;
        p.critChance = clampNumber(cc + 0.15, 0, STAT_CAPS.critChance, cc);
        const cm = Number.isFinite(p.critMul) ? p.critMul : 2;
        p.critMul = clampNumber(cm + 0.4, 1, STAT_CAPS.critMul, cm);
        p.lifesteal = clampNumber((p.lifesteal || 0) + 3, 0, STAT_CAPS.lifesteal, p.lifesteal || 0);
      }
    );
  } else if (cls === 'support') {
    push(
      'radiantAura',
      'Уникальное',
      '✺',
      'Сияющая аура',
      'Радиус волны света +15% и сила лечения +15%.',
      (p) => {
        const key = p.pulse > 0 ? 'pulse' : 'range';
        p[key] = clampNumber(p[key] * 1.15, 0, STAT_CAPS.supportRange, p[key]);
        p.range = Math.max(p.range, p.pulse || p.range);
        p.healingPower = clampNumber((Number.isFinite(p.healingPower) ? p.healingPower : 1) * 1.15, 0, STAT_CAPS.healingPower, 1);
      }
    );
    push(
      'sanctuary',
      'Уникальное',
      '⛨',
      'Святилище',
      'Щит на 30 единиц и регенерация +1.5 здоровья в секунду.',
      (p) => {
        p.shield = clampNumber((Number.isFinite(p.shield) ? p.shield : 0) + 30, 0, STAT_CAPS.shield, 0);
        const cur = Number.isFinite(p.regen) ? p.regen : 0;
        p.regen = clampNumber(cur + 1.5, 0, STAT_CAPS.regen, cur);
      }
    );
    push(
      'holyNova',
      'Комбинированное',
      '✦',
      'Святая нова',
      'Комбинация: +20% радиуса волны, оглушение 0.35 с и +0.2 к силе лечения.',
      (p) => {
        const key = p.pulse > 0 ? 'pulse' : 'range';
        p[key] = clampNumber(p[key] * 1.2, 0, STAT_CAPS.supportRange, p[key]);
        p.range = Math.max(p.range, p.pulse || p.range);
        p.stunOnHit = Math.max(p.stunOnHit || 0, 0.35);
        p.healingPower = clampNumber((Number.isFinite(p.healingPower) ? p.healingPower : 1) + 0.2, 0, STAT_CAPS.healingPower, 1);
      }
    );
  }

  return list;
}

export function isUpgradeCompatible(upgrade, player) {
  if (!upgrade || !player) return false;
  if (upgrade.classId && upgrade.classId !== player.classId) return false;
  if (Array.isArray(upgrade.classIds) && !upgrade.classIds.includes(player.classId)) return false;
  if (upgrade.requiresSpec) {
    if (player.classId !== 'mage' || player.mageElement !== upgrade.requiresSpec) return false;
  }
  return true;
}

export function createUpgradePool(player) {
  const cls = player.classId;
  const stacks = player.upgradeStacks || {};
  const all = [...buildCommonUpgrades(cls, player), ...buildSignatureUpgrades(cls, player)];
  const seen = new Set();
  const pool = [];
  for (const u of all) {
    if (!u || seen.has(u.id)) continue;
    if (!isUpgradeCompatible(u, player)) continue;
    const stack = stacks[u.id] || 0;
    seen.add(u.id);
    u.stacks = stack;
    pool.push(u);
  }
  return pool;
}

// Доступные для выбора улучшения: уже взятые одноразовые исключаются.
function rollableUpgrades(player) {
  return createUpgradePool(player).filter((u) => {
    if (!isUpgradeCompatible(u, player)) return false;
    if (u.once && ((player.upgradeStacks && player.upgradeStacks[u.id]) || 0) >= 1) return false;
    return true;
  });
}

// Выбирает count улучшений из доступного пула.
// На первом этапе сигнатурные улучшения предлагаются всегда, чтобы игрок
// познакомился с уникальной механикой класса. После первого взятого
// улучшения сигнатуры остаются в пуле, но уже не навязываются.
export function rollUpgradeChoices(player, count = 3, rng = Math.random) {
  const available = rollableUpgrades(player);
  const total = Math.min(Math.max(0, count), available.length);
  if (total <= 0) return [];
  const hasTakenAny = Object.values(player.upgradeStacks || {}).some((n) => n > 0);
  const signatures = available.filter((u) => u.signature);

  if (!hasTakenAny && signatures.length > 0) {
    const picked = shuffle(signatures.slice(), rng).slice(0, total);
    const pickedIds = new Set(picked.map((u) => u.id));
    const fill = shuffle(
      available.filter((u) => !u.signature && !pickedIds.has(u.id)),
      rng
    ).slice(0, Math.max(0, total - picked.length));
    return shuffle([...picked, ...fill], rng);
  }

  return shuffle(available.slice(), rng).slice(0, total);
}

export function applyUpgrade(player, upgrade) {
  if (
    !player ||
    !upgrade ||
    typeof upgrade !== 'object' ||
    typeof upgrade.apply !== 'function' ||
    typeof upgrade.id !== 'string' ||
    !upgrade.id ||
    !KNOWN_UPGRADE_IDS.has(upgrade.id) ||
    (SIGNATURE_CLASS[upgrade.id] && SIGNATURE_CLASS[upgrade.id] !== player.classId)
  ) {
    throw new Error('Invalid upgrade');
  }
  if (!isUpgradeCompatible(upgrade, player)) {
    throw new Error('Invalid upgrade');
  }
  upgrade.apply(player);
  if (!player.upgradeStacks) player.upgradeStacks = {};
  if (!Array.isArray(player.taken)) player.taken = [];
  if (!player.taken.includes(upgrade.id)) player.taken.push(upgrade.id);
}

const SUMMARY_LABELS = {
  damage: 'Урон',
  speed: 'Скорость',
  vitality: 'Здоровье',
  attackSpeed: 'Скорость атаки',
  armor: 'Защита',
  regen: 'Регенерация',
  healing: 'Лечение',
  range: 'Дальность',
  // Лучник
  pierce: 'Пробивная стрела',
  doubleShot: 'Двойной залп',
  stormVolley: 'Шквал стрел',
  // Мечник
  bloodlust: 'Жажда крови',
  crushing: 'Сокрушающий удар',
  titanCleave: 'Разрубающий титан',
  // Маг
  twinBolt: 'Двойной сгусток',
  arcaneOverload: 'Перегрузка взрыва',
  novaBurst: 'Вспышка новой',
  // Защитник
  bulwark: 'Несокрушимый щит',
  shieldBash: 'Таранный удар',
  fortress: 'Живая крепость',
  // Убийца
  deadlyPrecision: 'Смертоносная точность',
  shadowDance: 'Танец теней',
  executioner: 'Палач',
  // Жрица
  radiantAura: 'Сияющая аура',
  sanctuary: 'Святилище',
  holyNova: 'Святая нова',
};

export function getUpgradeSummary(player) {
  const s = player.upgradeStacks || {};
  return Object.entries(s)
    .filter(([, n]) => n > 0)
    .map(([id, n]) => ({ id, label: SUMMARY_LABELS[id] || id, count: n }));
}
