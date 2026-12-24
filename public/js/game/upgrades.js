// Система улучшений: восемь общих улучшений (доступны всем классам),
// три сигнатурных/комбинированных улучшения для каждого класса,
// а также классовые и стихийные улучшения управляемой сферы мага.
// Пул фильтрует несовместимые и уже максимальные улучшения; эффекты
// ограничены разумными потолками STAT_CAPS.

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
  // Маг: классовые улучшения сферы
  'manaWell',
  'arcaneConduit',
  'sphereExpansion',
  'swiftOrbit',
  // Маг: стихийные улучшения
  'fireEmbers',
  'fireBlast',
  'fireMastery',
  'staticField',
  'chainConduit',
  'stormEye',
  'stoneskin',
  'heavyGrip',
  'earthFortress',
  // Маг: сигнатурные улучшения сферы
  'deepReservoir',
  'greaterSphere',
  'arcaneResonance',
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
  deepReservoir: 'mage',
  greaterSphere: 'mage',
  arcaneResonance: 'mage',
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
    requiresSpec: opts.requiresSpec || null,
    maxStacks: Number.isFinite(opts.maxStacks) ? opts.maxStacks : opts.once ? 1 : Infinity,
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
      `Радиус управления сферой +18%. Сейчас: ${fmt(player.range)} → ${fmt(nextRange)}. Сфера сможет отлетать дальше от мага.`,
      (p) => {
        p.range = clampNumber(p.range * 1.18, 0, cap, p.range);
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

function buildMageUpgrades(cls, player) {
  if (cls !== 'mage') return [];
  const list = [];
  const stacks = player.upgradeStacks || {};
  const add = (u) => {
    if (!u) return;
    u.stacks = stacks[u.id] || 0;
    list.push(u);
  };

  if ((player.maxMana || 0) < STAT_CAPS.maxMana - 1e-6) {
    add(
      makeUpgrade(
        'manaWell',
        'Классовое',
        '✦',
        'Источник маны',
        'Максимум маны +22 и восстановление маны +1.5/с.',
        (p) => {
          const before = p.maxMana || 0;
          p.maxMana = clampNumber(before + 22, 0, STAT_CAPS.maxMana, before);
          p.mana = clampNumber((p.mana || 0) + (p.maxMana - before), 0, p.maxMana, p.mana || 0);
          p.manaRegen = clampNumber((p.manaRegen || 0) + 1.5, 0, STAT_CAPS.manaRegen, p.manaRegen || 0);
        },
        { classId: 'mage', maxStacks: 3, tone: 'sky' }
      )
    );
  }

  if ((player.manaCostMul || 1) > STAT_CAPS.manaCostMul + 1e-6) {
    add(
      makeUpgrade(
        'arcaneConduit',
        'Классовое',
        '⚡',
        'Магический проводник',
        'Расход маны при усилении −12% и восстановление маны +1/с.',
        (p) => {
          const cur = Number.isFinite(p.manaCostMul) ? p.manaCostMul : 1;
          p.manaCostMul = clampNumber(cur * 0.88, STAT_CAPS.manaCostMul, 1, cur);
          p.manaRegen = clampNumber((p.manaRegen || 0) + 1, 0, STAT_CAPS.manaRegen, p.manaRegen || 0);
        },
        { classId: 'mage', maxStacks: 2, tone: 'sky' }
      )
    );
  }

  if ((player.sphereAttackRadius || 62) < STAT_CAPS.sphereArea - 1e-6) {
    add(
      makeUpgrade(
        'sphereExpansion',
        'Классовое',
        '◎',
        'Расширение сферы',
        'Радиус поражения сферы +9 и видимый размер +1.5.',
        (p) => {
          p.sphereAttackRadius = clampNumber(
            (p.sphereAttackRadius || 62) + 9,
            20,
            STAT_CAPS.sphereArea,
            p.sphereAttackRadius || 62
          );
          p.sphereRadius = clampNumber((p.sphereRadius || 17) + 1.5, 10, 60, p.sphereRadius || 17);
        },
        { classId: 'mage', maxStacks: 3, tone: 'violet' }
      )
    );
  }

  if ((player.sphereTickInterval || 0.42) > 0.2 + 1e-6) {
    add(
      makeUpgrade(
        'swiftOrbit',
        'Классовое',
        '≫',
        'Быстрое вращение',
        'Интервал импульсов сферы −0.04 с (сфера бьёт чаще).',
        (p) => {
          p.sphereTickInterval = clampNumber(
            (p.sphereTickInterval || 0.42) - 0.04,
            0.18,
            1,
            p.sphereTickInterval || 0.42
          );
        },
        { classId: 'mage', maxStacks: 3, tone: 'teal' }
      )
    );
  }

  return list;
}

function buildElementUpgrades(player) {
  if (player.classId !== 'mage') return [];
  const el = player.mageElement;
  if (!el) return [];
  const stacks = player.upgradeStacks || {};
  const list = [];
  const add = (u) => {
    if (!u) return;
    u.stacks = stacks[u.id] || 0;
    list.push(u);
  };

  if (el === 'fire') {
    if ((player.burnBonus || 0) < 2.4 - 1e-6) {
      add(
        makeUpgrade(
          'fireEmbers',
          'Огонь',
          '🔥',
          'Тлеющие угли',
          'Каждый тик горения наносит +1.2 плоского урона, длительность горения +0.5 с.',
          (p) => {
            p.burnBonus = clampNumber((p.burnBonus || 0) + 1.2, 0, 2.4, p.burnBonus || 0);
            p.burnDurationBonus = clampNumber((p.burnDurationBonus || 0) + 0.5, 0, 4, p.burnDurationBonus || 0);
          },
          { classId: 'mage', requiresSpec: 'fire', maxStacks: 2, tone: 'amber' }
        )
      );
    }
    if ((player.sphereBurst || 0) < 40 - 1e-6) {
      add(
        makeUpgrade(
          'fireBlast',
          'Огонь',
          '✹',
          'Огненный взрыв',
          'Каждый импульс сферы наносит +4 плоского урона.',
          (p) => {
            p.sphereBurst = clampNumber((p.sphereBurst || 0) + 4, 0, 40, p.sphereBurst || 0);
          },
          { classId: 'mage', requiresSpec: 'fire', maxStacks: 3, tone: 'crimson' }
        )
      );
    }
    add(
      makeUpgrade(
        'fireMastery',
        'Огонь',
        '☄',
        'Мастерство пламени',
        'Каждый тик горения +2 плоского урона и +1 с, а каждый импульс сферы наносит ещё +5 урона.',
        (p) => {
          p.burnBonus = clampNumber((p.burnBonus || 0) + 2, 0, 4, p.burnBonus || 0);
          p.burnDurationBonus = clampNumber((p.burnDurationBonus || 0) + 1, 0, 4, p.burnDurationBonus || 0);
          p.sphereBurst = clampNumber((p.sphereBurst || 0) + 5, 0, 40, p.sphereBurst || 0);
        },
        { classId: 'mage', requiresSpec: 'fire', once: true, tone: 'amber' }
      )
    );
  } else if (el === 'electric') {
    if ((player.mageStunBonus || 0) < 0.56 - 1e-6) {
      add(
        makeUpgrade(
          'staticField',
          'Электричество',
          '⚡',
          'Статическое поле',
          'Оглушение от сферы и цепных молний +0.07 с.',
          (p) => {
            p.mageStunBonus = clampNumber((p.mageStunBonus || 0) + 0.07, 0, 0.6, p.mageStunBonus || 0);
          },
          { classId: 'mage', requiresSpec: 'electric', maxStacks: 2, tone: 'sky' }
        )
      );
    }
    if ((player.chainBonus || 0) < 4 - 1e-6) {
      add(
        makeUpgrade(
          'chainConduit',
          'Электричество',
          '≋',
          'Проводник молний',
          'Цепная молния задевает +1 цель, дальность цепи +25.',
          (p) => {
            p.chainBonus = clampNumber((p.chainBonus || 0) + 1, 0, 4, p.chainBonus || 0);
            p.chainRangeBonus = clampNumber((p.chainRangeBonus || 0) + 25, 0, 180, p.chainRangeBonus || 0);
          },
          { classId: 'mage', requiresSpec: 'electric', maxStacks: 2, tone: 'sky' }
        )
      );
    }
    add(
      makeUpgrade(
        'stormEye',
        'Электричество',
        '🌩',
        'Око бури',
        'Цепная молния задевает +2 цели, дальность цепи +40, оглушение +0.05 с.',
        (p) => {
          p.chainBonus = clampNumber((p.chainBonus || 0) + 2, 0, 4, p.chainBonus || 0);
          p.chainRangeBonus = clampNumber((p.chainRangeBonus || 0) + 40, 0, 180, p.chainRangeBonus || 0);
          p.mageStunBonus = clampNumber((p.mageStunBonus || 0) + 0.05, 0, 0.6, p.mageStunBonus || 0);
        },
        { classId: 'mage', requiresSpec: 'electric', once: true, tone: 'violet' }
      )
    );
  } else if (el === 'earth') {
    if ((player.earthShieldBonus || 0) < 24 - 1e-6) {
      add(
        makeUpgrade(
          'stoneskin',
          'Земля',
          '⛰',
          'Каменная кожа',
          'Щит за импульс сферы +3 и максимальное здоровье +10.',
          (p) => {
            p.earthShieldBonus = clampNumber((p.earthShieldBonus || 0) + 3, 0, 30, p.earthShieldBonus || 0);
            const before = p.maxHp;
            p.maxHp = clampNumber(p.maxHp + 10, 1, STAT_CAPS.maxHp, p.maxHp);
            const added = p.maxHp - before;
            if (added > 0) p.hp = Math.min(p.maxHp, p.hp + added);
          },
          { classId: 'mage', requiresSpec: 'earth', maxStacks: 2, tone: 'teal' }
        )
      );
    }
    if ((player.earthSlowBonus || 0) < 1.5 - 1e-6) {
      add(
        makeUpgrade(
          'heavyGrip',
          'Земля',
          '⛓',
          'Тяжёлые оковы',
          'Замедление Земли длится +0.3 с, а здоровье +6.',
          (p) => {
            p.earthSlowBonus = clampNumber((p.earthSlowBonus || 0) + 0.3, 0, 2, p.earthSlowBonus || 0);
            const before = p.maxHp;
            p.maxHp = clampNumber(p.maxHp + 6, 1, STAT_CAPS.maxHp, p.maxHp);
            const added = p.maxHp - before;
            if (added > 0) p.hp = Math.min(p.maxHp, p.hp + added);
          },
          { classId: 'mage', requiresSpec: 'earth', maxStacks: 2, tone: 'violet' }
        )
      );
    }
    add(
      makeUpgrade(
        'earthFortress',
        'Земля',
        '🛡',
        'Земная твердыня',
        'Здоровье +25, получаемый урон −4% и щит за импульс +5.',
        (p) => {
          const before = p.maxHp;
          p.maxHp = clampNumber(p.maxHp + 25, 1, STAT_CAPS.maxHp, p.maxHp);
          const added = p.maxHp - before;
          if (added > 0) p.hp = Math.min(p.maxHp, p.hp + added);
          p.damageReduction = clampNumber(
            (p.damageReduction || 0) + 0.04,
            0,
            STAT_CAPS.damageReduction,
            p.damageReduction || 0
          );
          p.earthShieldBonus = clampNumber((p.earthShieldBonus || 0) + 5, 0, 30, p.earthShieldBonus || 0);
        },
        { classId: 'mage', requiresSpec: 'earth', once: true, tone: 'teal' }
      )
    );
  }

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
      'deepReservoir',
      'Уникальное',
      '✦',
      'Глубокий резервуар',
      'Максимум маны +40, восстановление маны +4/с и расход при усилении −15%.',
      (p) => {
        const before = p.maxMana || 0;
        p.maxMana = clampNumber(before + 40, 0, STAT_CAPS.maxMana, before);
        p.mana = clampNumber((p.mana || 0) + (p.maxMana - before), 0, p.maxMana, p.mana || 0);
        p.manaRegen = clampNumber((p.manaRegen || 0) + 4, 0, STAT_CAPS.manaRegen, p.manaRegen || 0);
        const cur = Number.isFinite(p.manaCostMul) ? p.manaCostMul : 1;
        p.manaCostMul = clampNumber(cur * 0.85, STAT_CAPS.manaCostMul, 1, cur);
      }
    );
    push(
      'greaterSphere',
      'Уникальное',
      '◎',
      'Великая сфера',
      'Радиус поражения сферы +16, видимый размер +4 и ещё +15% к радиусу поражения.',
      (p) => {
        p.sphereAttackRadius = clampNumber(
          (p.sphereAttackRadius || 62) + 16,
          20,
          STAT_CAPS.sphereArea,
          p.sphereAttackRadius || 62
        );
        p.sphereRadius = clampNumber((p.sphereRadius || 17) + 4, 10, 60, p.sphereRadius || 17);
        p.sphereAreaMul = clampNumber((p.sphereAreaMul || 1) + 0.15, 0.5, 3, p.sphereAreaMul || 1);
      }
    );
    push(
      'arcaneResonance',
      'Комбинированное',
      '✺',
      'Магический резонанс',
      'Комбинация: +6 плоского урона импульса, интервал импульсов −0.05 с и восстановление маны +2/с.',
      (p) => {
        p.sphereBurst = clampNumber((p.sphereBurst || 0) + 6, 0, 40, p.sphereBurst || 0);
        p.sphereTickInterval = clampNumber(
          (p.sphereTickInterval || 0.42) - 0.05,
          0.18,
          1,
          p.sphereTickInterval || 0.42
        );
        p.manaRegen = clampNumber((p.manaRegen || 0) + 2, 0, STAT_CAPS.manaRegen, p.manaRegen || 0);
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

function upgradeMaxStacks(upgrade) {
  if (Number.isFinite(upgrade.maxStacks) && upgrade.maxStacks > 0) return upgrade.maxStacks;
  return upgrade.once ? 1 : Infinity;
}

export function createUpgradePool(player) {
  const cls = player.classId;
  const stacks = player.upgradeStacks || {};
  const all = [
    ...buildCommonUpgrades(cls, player),
    ...buildMageUpgrades(cls, player),
    ...buildElementUpgrades(player),
    ...buildSignatureUpgrades(cls, player),
  ];
  const seen = new Set();
  const pool = [];
  for (const u of all) {
    if (!u || seen.has(u.id)) continue;
    if (!isUpgradeCompatible(u, player)) continue;
    const stack = stacks[u.id] || 0;
    if (stack >= upgradeMaxStacks(u)) continue;
    seen.add(u.id);
    u.stacks = stack;
    pool.push(u);
  }
  return pool;
}

// Доступные для выбора улучшения: уже взятые одноразовые и максимальные исключаются.
function rollableUpgrades(player) {
  return createUpgradePool(player).filter((u) => {
    if (!isUpgradeCompatible(u, player)) return false;
    const stack = (player.upgradeStacks && player.upgradeStacks[u.id]) || 0;
    return stack < upgradeMaxStacks(u);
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
  // Маг: классовые и стихийные улучшения
  manaWell: 'Источник маны',
  arcaneConduit: 'Магический проводник',
  sphereExpansion: 'Расширение сферы',
  swiftOrbit: 'Быстрое вращение',
  fireEmbers: 'Тлеющие угли',
  fireBlast: 'Огненный взрыв',
  fireMastery: 'Мастерство пламени',
  staticField: 'Статическое поле',
  chainConduit: 'Проводник молний',
  stormEye: 'Око бури',
  stoneskin: 'Каменная кожа',
  heavyGrip: 'Тяжёлые оковы',
  earthFortress: 'Земная твердыня',
  // Маг: сигнатурные улучшения
  deepReservoir: 'Глубокий резервуар',
  greaterSphere: 'Великая сфера',
  arcaneResonance: 'Магический резонанс',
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
