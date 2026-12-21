// Система улучшений.
// Пять базовых категорий (урон, скорость, здоровье, скорость атаки, дальность)
// доступны обоим классам, но названия, иконки и значения у классов разные.
// Дополнительно у каждого класса есть два уникальных «фирменных» улучшения,
// которые можно взять только один раз.

import { shuffle } from '../core/utils.js';
import { STAT_CAPS } from './config.js';

function fmt(n) {
  return Math.round(n).toLocaleString('ru-RU');
}

function clampNumber(value, min, max, fallback = min) {
  if (!Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

export function createUpgradePool(player) {
  const cls = player.classId;
  const endless = player.mode === 'endless';
  const stacks = player.upgradeStacks || {};
  const stack = (id) => stacks[id] || 0;

  const nextDamage = Math.min(STAT_CAPS.damage, player.damage * 1.2);
  const nextSpeed = Math.min(STAT_CAPS.speed, player.speed * 1.1);
  const nextMaxHp = Math.min(STAT_CAPS.maxHp, player.maxHp + 26);
  const nextAttackSpeed = Math.min(STAT_CAPS.attackSpeed, player.attackSpeed * 1.15);

  const pool = [
    {
      id: 'damage',
      tag: 'Урон',
      icon: '⚔',
      tone: 'crimson',
      title: cls === 'archer' ? 'Острые наконечники' : 'Тяжёлый клинок',
      desc:
        cls === 'archer'
          ? `Урон стрел +20%. Сейчас: ${fmt(player.damage)} → ${fmt(nextDamage)}`
          : `Урон клинка +20%. Сейчас: ${fmt(player.damage)} → ${fmt(nextDamage)}`,
      stacks: stack('damage'),
      apply(p) {
        p.damage = clampNumber(p.damage * 1.2, 0, STAT_CAPS.damage, p.damage);
        p.upgradeStacks.damage = (p.upgradeStacks.damage || 0) + 1;
      },
    },
    {
      id: 'speed',
      tag: 'Скорость',
      icon: '≫',
      tone: 'teal',
      title: cls === 'archer' ? 'Лёгкий шаг' : 'Поступь берсерка',
      desc: `Скорость передвижения +10%. Сейчас: ${fmt(player.speed)} → ${fmt(nextSpeed)}`,
      stacks: stack('speed'),
      apply(p) {
        p.speed = clampNumber(p.speed * 1.1, 0, STAT_CAPS.speed, p.speed);
        p.upgradeStacks.speed = (p.upgradeStacks.speed || 0) + 1;
      },
    },
    {
      id: 'vitality',
      tag: 'Здоровье',
      icon: '❤',
      tone: 'rose',
      title: cls === 'archer' ? 'Дыхание леса' : 'Крепость духа',
      desc: `Максимальное здоровье +26 и лечение на 26. Сейчас: ${fmt(player.maxHp)} → ${fmt(nextMaxHp)}`,
      stacks: stack('vitality'),
      apply(p) {
        const before = p.maxHp;
        p.maxHp = clampNumber(p.maxHp + 26, 1, STAT_CAPS.maxHp, p.maxHp);
        const added = p.maxHp - before;
        if (added > 0) {
          if (typeof p.heal === 'function') p.heal(added);
          else p.hp = Math.min(p.maxHp, p.hp + added);
        }
        p.upgradeStacks.vitality = (p.upgradeStacks.vitality || 0) + 1;
      },
    },
    {
      id: 'attackSpeed',
      tag: 'Скорость атаки',
      icon: '⚡',
      tone: 'amber',
      title: cls === 'archer' ? 'Быстрый натяг' : 'Ярость клинка',
      desc: `Скорость атаки +15%. Сейчас: ${player.attackSpeed.toFixed(2)} → ${nextAttackSpeed.toFixed(2)} уд/с`,
      stacks: stack('attackSpeed'),
      apply(p) {
        p.attackSpeed = clampNumber(p.attackSpeed * 1.15, 0.1, STAT_CAPS.attackSpeed, p.attackSpeed);
        p.upgradeStacks.attackSpeed = (p.upgradeStacks.attackSpeed || 0) + 1;
      },
    },
  ];

  if (cls === 'archer') {
    const newRange = Math.min(STAT_CAPS.archerRange, player.range * 1.18);
    const newArrowSpeed = Math.min(STAT_CAPS.projectileSpeed, player.projectileSpeed * 1.08);
    pool.push({
      id: 'range',
      tag: 'Дальность',
      icon: '➤',
      tone: 'sky',
      title: 'Оперение ветра',
      desc: `Дальность полёта стрел +18% и скорость стрел +8%. Сейчас: ${fmt(player.range)} → ${fmt(newRange)}`,
      stacks: stack('range'),
      apply(p) {
        p.range = clampNumber(p.range * 1.18, 0, STAT_CAPS.archerRange, p.range);
        p.projectileSpeed = clampNumber(
          p.projectileSpeed * 1.08,
          0,
          STAT_CAPS.projectileSpeed,
          p.projectileSpeed
        );
        p.upgradeStacks.range = (p.upgradeStacks.range || 0) + 1;
      },
    });

    pool.push({
      id: 'pierce',
      tag: 'Уникальное',
      icon: '☄',
      tone: 'violet',
      title: 'Пробивная стрела',
      desc: 'Стрелы насквозь пробивают ещё 2 врагов и продолжают лететь дальше.',
      stacks: stack('pierce'),
      once: true,
      signature: true,
      apply(p) {
        p.pierce += 2;
        p.upgradeStacks.pierce = (p.upgradeStacks.pierce || 0) + 1;
      },
    });

    pool.push({
      id: 'doubleShot',
      tag: 'Уникальное',
      icon: '⋔',
      tone: 'violet',
      title: 'Двойной залп',
      desc: 'Каждая атака выпускает ещё одну стрелу веером. Больше стрел — больше урона по толпе и боссам.',
      stacks: stack('doubleShot'),
      once: true,
      signature: true,
      apply(p) {
        p.projectiles += 1;
        p.upgradeStacks.doubleShot = (p.upgradeStacks.doubleShot || 0) + 1;
      },
    });
  } else {
    const nextRange = Math.min(STAT_CAPS.swordsmanRange, player.range * 1.15);
    const newArcDeg = Math.min(
      (STAT_CAPS.arc / Math.PI) * 180,
      ((player.arc * 1.12) / Math.PI) * 180
    );
    pool.push({
      id: 'range',
      tag: 'Дальность',
      icon: '➤',
      tone: 'sky',
      title: 'Широкий замах',
      desc: `Радиус взмаха +15%, ширина сектора +12%. Сейчас: ${fmt(player.range)} → ${fmt(nextRange)}, ${Math.round((player.arc / Math.PI) * 180)}° → ${Math.round(newArcDeg)}°`,
      stacks: stack('range'),
      apply(p) {
        p.range = clampNumber(p.range * 1.15, 0, STAT_CAPS.swordsmanRange, p.range);
        p.arc = Math.min(STAT_CAPS.arc, p.arc * 1.12);
        p.upgradeStacks.range = (p.upgradeStacks.range || 0) + 1;
      },
    });

    pool.push({
      id: 'bloodlust',
      tag: 'Уникальное',
      icon: '☠',
      tone: 'violet',
      title: 'Жажда крови',
      desc: 'Каждый убитый враг восстанавливает ещё 4 здоровья (всего 6 за убийство).',
      stacks: stack('bloodlust'),
      once: true,
      signature: true,
      apply(p) {
        p.lifesteal += 4;
        p.upgradeStacks.bloodlust = (p.upgradeStacks.bloodlust || 0) + 1;
      },
    });

    pool.push({
      id: 'crushing',
      tag: 'Уникальное',
      icon: '✹',
      tone: 'violet',
      title: 'Сокрушающий удар',
      desc: 'Взмах оглушает врагов на 0.7 с и отбрасывает их на 50% сильнее. Появляется ударная волна.',
      stacks: stack('crushing'),
      once: true,
      signature: true,
      apply(p) {
        p.stunOnHit = Math.max(p.stunOnHit, 0.7);
        p.knockbackMul *= 1.5;
        p.hasShockwave = true;
        p.upgradeStacks.crushing = (p.upgradeStacks.crushing || 0) + 1;
      },
    });
  }

  // Новые повторяемые улучшения доступны только в Endless Mode,
  // чтобы не менять классический пул и баланс Classic Mode.
  if (endless) {
    const currentHeal = Number.isFinite(player.healingPower) ? player.healingPower : 1;
    const nextHeal = Math.min(STAT_CAPS.healingPower, currentHeal * 1.25);
    pool.push({
      id: 'healing',
      tag: 'Лечение',
      icon: '✚',
      tone: 'teal',
      title: cls === 'archer' ? 'Живительный сок' : 'Второе дыхание',
      desc: `Сила лечения +25% (включая жажду боя). Сейчас: ×${currentHeal.toFixed(2)} → ×${nextHeal.toFixed(2)}`,
      stacks: stack('healing'),
      repeatableEndless: true,
      apply(p) {
        const cur = Number.isFinite(p.healingPower) ? p.healingPower : 1;
        p.healingPower = Math.min(STAT_CAPS.healingPower, cur * 1.25);
        p.upgradeStacks.healing = (p.upgradeStacks.healing || 0) + 1;
      },
    });

    const currentArmor = Number.isFinite(player.damageReduction) ? player.damageReduction : 0;
    const nextArmor = Math.min(STAT_CAPS.damageReduction, currentArmor + 0.08);
    pool.push({
      id: 'armor',
      tag: 'Защита',
      icon: '❖',
      tone: 'violet',
      title: cls === 'archer' ? 'Теневой плащ' : 'Каменная кожа',
      desc: `Получаемый урон −8% (максимум −50%). Сейчас: −${Math.round(currentArmor * 100)}% → −${Math.round(nextArmor * 100)}%`,
      stacks: stack('armor'),
      repeatableEndless: true,
      apply(p) {
        const cur = Number.isFinite(p.damageReduction) ? p.damageReduction : 0;
        p.damageReduction = Math.min(STAT_CAPS.damageReduction, cur + 0.08);
        p.upgradeStacks.armor = (p.upgradeStacks.armor || 0) + 1;
      },
    });
  }

  return pool;
}

// Выбирает count улучшений из доступного пула.
// Одноразовые улучшения исключаются, если уже взяты.
// На первом этапе улучшений фирменные (signature) улучшения класса предлагаются
// всегда — так игрок гарантированно знакомится с уникальной механикой класса.
export function rollUpgradeChoices(player, count = 3, rng = Math.random) {
  const available = createUpgradePool(player).filter(
    (u) => !(u.once && (player.upgradeStacks?.[u.id] || 0) > 0)
  );
  const total = Math.min(count, available.length);
  if (total <= 0) return [];
  const hasTakenAny = Object.values(player.upgradeStacks || {}).some((n) => n > 0);
  const signatures = available.filter((u) => u.signature);

  if (!hasTakenAny && signatures.length > 0) {
    const picked = shuffle(signatures, rng).slice(0, total);
    const pickedIds = new Set(picked.map((u) => u.id));
    const fill = shuffle(available.filter((u) => !u.signature && !pickedIds.has(u.id)), rng).slice(
      0,
      Math.max(0, total - picked.length)
    );
    return shuffle([...picked, ...fill], rng);
  }

  const shuffled = shuffle(available, rng);
  return shuffled.slice(0, total);
}

export function applyUpgrade(player, upgrade) {
  if (!upgrade || typeof upgrade.apply !== 'function') {
    throw new Error('Invalid upgrade');
  }
  upgrade.apply(player);
  if (!player.upgradeStacks) player.upgradeStacks = {};
  if (!Array.isArray(player.taken)) player.taken = [];
  if (!player.taken.includes(upgrade.id)) player.taken.push(upgrade.id);
}

// Краткая сводка текущих характеристик (для HUD/экранов).
export function getUpgradeSummary(player) {
  const s = player.upgradeStacks || {};
  const labels = {
    damage: 'Урон',
    speed: 'Скорость',
    vitality: 'Здоровье',
    attackSpeed: 'Скорость атаки',
    range: 'Дальность',
    healing: 'Лечение',
    armor: 'Защита',
    pierce: 'Пробивание',
    doubleShot: 'Двойной залп',
    bloodlust: 'Жажда крови',
    crushing: 'Сокрушающий удар',
  };
  return Object.entries(s)
    .filter(([, n]) => n > 0)
    .map(([id, n]) => ({ id, label: labels[id] || id, count: n }));
}
