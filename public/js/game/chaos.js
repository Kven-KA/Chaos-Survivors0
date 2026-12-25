// Chaos Mode: расширяемая система случайных событий-модификаторов.
// Каждое событие имеет предвестник (телеграф), длительность, ограниченные
// модификаторы и полную очистку эффектов по завершении.
//
// События могут приходить от Chaos Prompt AI (провайдер передаёт уже
// провалидированный объект), но клиент НИКОГДА не исполняет произвольный код:
// принимаются только поля из белого списка с числовыми пределами.

import { CHAOS_AI, GAME, STAT_CAPS } from './config.js';
import { rand, clamp } from '../core/utils.js';

export const CHAOS_MODIFIER_KEYS = [
  'playerDamageMul',
  'playerSpeedMul',
  'playerAttackSpeedMul',
  'enemySpeedMul',
  'enemyDamageMul',
  'enemyHpMul',
  'spawnIntervalMul',
  'xpMul',
];

export const CHAOS_STRIKE_KEYS = ['strikeInterval', 'strikeDamage', 'strikeRadius', 'strikeCount'];

// Пределы числовых параметров (единые для клиента и сервера).
export const CHAOS_LIMITS = {
  duration: [CHAOS_AI.minDuration, CHAOS_AI.maxDuration],
  warning: [CHAOS_AI.minWarning, CHAOS_AI.maxWarning],
  playerDamageMul: [0.5, 2.0],
  playerSpeedMul: [0.7, 1.4],
  playerAttackSpeedMul: [0.7, 1.5],
  enemySpeedMul: [0.6, 1.5],
  enemyDamageMul: [0.6, 1.6],
  enemyHpMul: [0.6, 1.6],
  spawnIntervalMul: [0.6, 1.6],
  xpMul: [0.6, 2.0],
  strikeInterval: [0, 3.0],
  strikeDamage: [0, 30],
  strikeRadius: [40, 150],
  strikeCount: [0, 3],
};

export const DEFAULT_CHAOS_MODIFIERS = {
  playerDamageMul: 1,
  playerSpeedMul: 1,
  playerAttackSpeedMul: 1,
  enemySpeedMul: 1,
  enemyDamageMul: 1,
  enemyHpMul: 1,
  spawnIntervalMul: 1,
  xpMul: 1,
  strikeInterval: 0,
  strikeDamage: 0,
  strikeRadius: 0,
  strikeCount: 0,
};

export const LOCAL_CHAOS_EVENTS = [
  {
    id: 'blood-moon',
    name: 'Кровавая луна',
    description: 'Враги быстрее и злее, но щедрее делятся опытом.',
    icon: '☾',
    color: '239, 68, 68',
    duration: 18,
    warning: 2,
    modifiers: { enemySpeedMul: 1.12, enemyDamageMul: 1.25, xpMul: 1.25 },
  },
  {
    id: 'battle-frenzy',
    name: 'Безумие битвы',
    description: 'Ваш урон и скорость атаки растут, но враги бьют сильнее.',
    icon: '⚡',
    color: '251, 191, 36',
    duration: 16,
    warning: 1.8,
    modifiers: {
      playerDamageMul: 1.35,
      playerAttackSpeedMul: 1.2,
      enemyDamageMul: 1.15,
    },
  },
  {
    id: 'heavy-steps',
    name: 'Тяжёлая поступь',
    description: 'Все замедляются, а орда наступает реже.',
    icon: '⛰',
    color: '148, 163, 184',
    duration: 16,
    warning: 1.6,
    modifiers: { playerSpeedMul: 0.85, enemySpeedMul: 0.8, spawnIntervalMul: 0.85 },
  },
  {
    id: 'meteor-rain',
    name: 'Метеоритный дождь',
    description: 'Хаос бомбардирует арену. Круги — телеграфы: успейте уйти!',
    icon: '☄',
    color: '249, 115, 22',
    duration: 16,
    warning: 2.2,
    modifiers: {
      enemyDamageMul: 1.05,
      strikeInterval: 1.7,
      strikeDamage: 12,
      strikeRadius: 78,
      strikeCount: 2,
    },
  },
  {
    id: 'chaos-gift',
    name: 'Дар Хаоса',
    description: 'Опыт льётся рекой, но враги становятся крепче и быстрее.',
    icon: '✦',
    color: '192, 132, 252',
    duration: 18,
    warning: 1.8,
    modifiers: { xpMul: 1.8, enemySpeedMul: 1.15, enemyHpMul: 1.1 },
  },
  {
    id: 'great-hunt',
    name: 'Великая охота',
    description: 'Орда несётся на вас, но и ваш удар становится весомее.',
    icon: '☠',
    color: '244, 114, 182',
    duration: 18,
    warning: 2,
    modifiers: {
      enemySpeedMul: 1.22,
      playerDamageMul: 1.15,
      spawnIntervalMul: 1.15,
      xpMul: 1.2,
    },
  },
  {
    id: 'crystal-power',
    name: 'Хрустальная мощь',
    description: 'Огромный урон с обеих сторон. Один удар решает всё.',
    icon: '♦',
    color: '103, 232, 249',
    duration: 14,
    warning: 1.8,
    modifiers: { playerDamageMul: 1.6, enemyDamageMul: 1.45 },
  },
  {
    id: 'calm-before-storm',
    name: 'Затишье перед бурей',
    description: 'Враги медленнее и приходят реже. Передохните.',
    icon: '☁',
    color: '134, 239, 172',
    duration: 14,
    warning: 1.5,
    modifiers: { enemySpeedMul: 0.85, spawnIntervalMul: 1.3, playerSpeedMul: 1.08 },
  },
];

function num(value, range, fallback) {
  if (!Number.isFinite(value)) return fallback;
  return clamp(value, range[0], range[1]);
}

function cleanText(value, maxLen) {
  if (typeof value !== 'string') return '';
  // Режем по code points, чтобы не разорвать surrogate pair (эмодзи-иконки).
  return Array.from(
    value
      .replace(/[\u0000-\u001f\u007f<>]/g, '')
      .trim()
  )
    .slice(0, maxLen)
    .join('');
}

// Валидация и нормализация события из любого (недоверенного) источника.
export function validateChaosEvent(raw, fallbackModifiers = DEFAULT_CHAOS_MODIFIERS) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const id = cleanText(raw.id, 32)
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '');
  const name = cleanText(raw.name, 48);
  const description = cleanText(raw.description, 160);
  if (!id || !name || !description) return null;

  const colorRaw = typeof raw.color === 'string' ? raw.color : '';
  const colorParts = colorRaw.split(',').map((s) => Number(s.trim()));
  const color =
    colorParts.length === 3 && colorParts.every((n) => Number.isFinite(n) && n >= 0 && n <= 255)
      ? colorParts.map((n) => Math.round(n)).join(', ')
      : '192, 132, 252';

  const srcMods = raw.modifiers && typeof raw.modifiers === 'object' ? raw.modifiers : {};
  const modifiers = { ...DEFAULT_CHAOS_MODIFIERS };
  for (const key of CHAOS_MODIFIER_KEYS) {
    modifiers[key] = num(srcMods[key], CHAOS_LIMITS[key], fallbackModifiers[key] ?? 1);
  }
  for (const key of CHAOS_STRIKE_KEYS) {
    modifiers[key] = num(srcMods[key], CHAOS_LIMITS[key], fallbackModifiers[key] ?? 0);
  }
  if (modifiers.strikeInterval <= 0) {
    modifiers.strikeDamage = 0;
    modifiers.strikeCount = 0;
    modifiers.strikeRadius = 0;
  } else if (modifiers.strikeCount > 0) {
    modifiers.strikeCount = Math.max(1, Math.round(modifiers.strikeCount));
    if (modifiers.strikeRadius < 40) modifiers.strikeRadius = 40;
  }
  // Модификаторы не могут быть NaN/Infinity.
  for (const key of [...CHAOS_MODIFIER_KEYS, ...CHAOS_STRIKE_KEYS]) {
    if (!Number.isFinite(modifiers[key])) modifiers[key] = DEFAULT_CHAOS_MODIFIERS[key];
  }

  return {
    id,
    name,
    description,
    icon: cleanText(raw.icon, 4) || '✦',
    color,
    duration: num(raw.duration, CHAOS_LIMITS.duration, CHAOS_AI.defaultDuration),
    warning: num(raw.warning, CHAOS_LIMITS.warning, 1.8),
    modifiers,
    source: cleanText(raw.source, 16) || 'local',
  };
}

export function normalizeChaosEvent(event, source = 'local') {
  const clean = validateChaosEvent(event);
  if (!clean) return null;
  return { ...clean, source };
}

export class ChaosManager {
  constructor(opts = {}) {
    this.rng = typeof opts.rng === 'function' ? opts.rng : Math.random;
    this.provider = typeof opts.provider === 'function' ? opts.provider : null;
    this.events = Array.isArray(opts.events) && opts.events.length ? opts.events : LOCAL_CHAOS_EVENTS;
    this.reset();
  }

  reset() {
    this.phase = 'idle';
    this.current = null;
    this.phaseTimer = 0;
    this.timeUntilNext = GAME.chaosFirstEventDelay;
    this.eventCount = 0;
    this.strikes = [];
    this.strikeTimer = 0;
    this.prefetched = null;
    this.recent = [];
    this._prefetching = false;
    this.directorEvent = null;
    this._generation = (this._generation || 0) + 1;
  }

  // Канонический результат AI Chaos Director превращается в обычное событие
  // Chaos Mode (только allowlisted числовые модификаторы, без нового кода).
  setDirectorResult(result) {
    if (!result || typeof result !== 'object' || Array.isArray(result)) return null;
    const rawId = String(result.runId || '')
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, '')
      .slice(-24);
    const ev = validateChaosEvent({
      id: rawId ? `director-${rawId}` : 'director-run',
      name: result.title,
      description: result.description,
      icon: result.icon || '✦',
      color: result.color || '192, 132, 252',
      duration: result.duration,
      warning: result.warning,
      modifiers: result.modifiers,
      source: result.aiGenerated ? 'director-ai' : 'director-local',
    });
    if (!ev) return null;
    this.directorEvent = ev;
    if (this.phase === 'idle') this.timeUntilNext = Math.min(Number.isFinite(this.timeUntilNext) ? this.timeUntilNext : 3, 3);
    return ev;
  }

  setProvider(provider) {
    this.provider = typeof provider === 'function' ? provider : null;
    if (this.provider) this.prefetch();
  }

  // Асинхронная предзагрузка события от AI-провайдера (не блокирует игру).
  prefetch() {
    if (!this.provider || this._prefetching || this.prefetched) return;
    this._prefetching = true;
    const gen = this._generation;
    const ctx = {
      wave: 1,
      time: 0,
      recent: this.recent.slice(-4),
      active: this.current ? this.current.id : null,
    };
    Promise.resolve()
      .then(() => this.provider(ctx))
      .then((raw) => {
        if (gen !== this._generation) return;
        const ev = normalizeChaosEvent(raw, 'ai');
        if (ev && !this.recent.includes(ev.id)) this.prefetched = ev;
      })
      .catch(() => {})
      .finally(() => {
        if (gen === this._generation) this._prefetching = false;
      });
  }

  modifiers() {
    if (this.phase === 'active' && this.current) return this.current.modifiers;
    return DEFAULT_CHAOS_MODIFIERS;
  }

  activeModifier(key, fallback = 1) {
    const v = this.modifiers()[key];
    return Number.isFinite(v) ? v : fallback;
  }

  get timeLeft() {
    if (this.phase === 'idle') return 0;
    return Math.max(0, this.phaseTimer);
  }

  pickLocalEvent() {
    const available = this.events.filter((e) => !this.recent.includes(e.id));
    const pool = available.length ? available : this.events;
    const idx = Math.floor(this.rng() * pool.length) % pool.length;
    return normalizeChaosEvent(pool[idx], 'local');
  }

  beginWarning(game, context = {}) {
    let ev = this.prefetched;
    this.prefetched = null;
    if (!ev && this.directorEvent) {
      ev = { ...this.directorEvent, modifiers: { ...this.directorEvent.modifiers } };
      // Результат Director задаёт стартовое событие Хаоса один раз,
      // дальше идут обычные локальные события Chaos Mode.
      this.directorEvent = null;
    }
    if (!ev) ev = this.pickLocalEvent();
    if (!ev) return;
    this.current = ev;
    this.phase = 'warning';
    this.phaseTimer = ev.warning;
    game.audio?.play('chaosWarn');
    if (typeof game.ui?.showBanner === 'function') {
      game.ui.showBanner('ПРЕДВЕСТНИК ХАОСА', `${ev.icon} ${ev.name}: ${ev.description}`, 'chaos');
    }
    if (typeof game.onChaosEvent === 'function') game.onChaosEvent(ev, 'warning');
    void context;
  }

  activate(game) {
    const ev = this.current;
    if (!ev) return;
    this.phase = 'active';
    this.phaseTimer = ev.duration;
    this.eventCount += 1;
    this.strikeTimer = ev.modifiers.strikeInterval > 0 ? 0.5 : 0;
    this.strikes = [];
    this.recent.push(ev.id);
    if (this.recent.length > 4) this.recent.shift();
    game.audio?.play('chaosEvent');
    if (typeof game.ui?.showBanner === 'function') {
      game.ui.showBanner(`${ev.icon} ${ev.name.toUpperCase()}`, ev.description, 'chaos');
    }
    if (typeof game.onChaosEvent === 'function') game.onChaosEvent(ev, 'active');
    this.prefetch();
  }

  endEvent(game) {
    const ev = this.current;
    this.phase = 'idle';
    this.current = null;
    this.strikes = [];
    this.phaseTimer = 0;
    const span = Math.max(
      GAME.chaosEventMinGap,
      GAME.chaosEventInterval - (GAME.chaosEventInterval - GAME.chaosEventMinGap) * 0.4
    );
    this.timeUntilNext = span + this.rng() * 8;
    if (ev) {
      game.audio?.play('chaosEnd');
      if (typeof game.onChaosEvent === 'function') game.onChaosEvent(ev, 'end');
    }
  }

  stop(game) {
    if (this.phase === 'active' && this.current && typeof game?.onChaosEvent === 'function') {
      game.onChaosEvent(this.current, 'end');
    }
    this.reset();
  }

  update(dt, game) {
    if (!Number.isFinite(dt) || dt <= 0) return;
    if (this.phase === 'idle') {
      this.timeUntilNext -= dt;
      if (this.timeUntilNext <= 0) this.beginWarning(game, { wave: game.wave });
      return;
    }
    if (this.phase === 'warning') {
      this.phaseTimer -= dt;
      if (this.phaseTimer <= 0) this.activate(game);
      return;
    }

    // active
    this.phaseTimer -= dt;
    this.updateStrikes(dt, game);
    if (this.phaseTimer <= 0) {
      this.endEvent(game);
      return;
    }
  }

  updateStrikes(dt, game) {
    const mods = this.modifiers();
    if (mods.strikeInterval > 0 && mods.strikeCount > 0 && mods.strikeDamage > 0) {
      this.strikeTimer -= dt;
      if (this.strikeTimer <= 0) {
        this.strikeTimer = Math.max(0.35, mods.strikeInterval);
        this.spawnStrikes(game, mods);
      }
    }

    for (let i = this.strikes.length - 1; i >= 0; i--) {
      const s = this.strikes[i];
      s.timer -= dt;
      if (s.timer <= 0) {
        this.detonateStrike(s, game);
        this.strikes.splice(i, 1);
      }
    }
  }

  spawnStrikes(game, mods) {
    const count = Math.min(3, Math.round(mods.strikeCount));
    const players =
      typeof game.getPlayers === 'function' ? game.getPlayers() : game.player ? [game.player] : [];
    for (let i = 0; i < count; i++) {
      const target = players.length ? players[Math.floor(this.rng() * players.length) % players.length] : null;
      if (!target) continue;
      const radius = clamp(mods.strikeRadius, 40, 150);
      const angle = this.rng() * Math.PI * 2;
      const dist = this.rng() * 150;
      const x = clamp(target.x + Math.cos(angle) * dist, 98 + radius * 0.4, 1702 - radius * 0.4);
      const y = clamp(target.y + Math.sin(angle) * dist, 98 + radius * 0.4, 1252 - radius * 0.4);
      const warn = 1.15;
      this.strikes.push({ x, y, radius, damage: mods.strikeDamage, timer: warn, warn });
      game.effects?.telegraph({
        shape: 'circle',
        x,
        y,
        radius,
        life: warn,
        color: '249, 115, 22',
      });
      game.audio?.play('chaosWarn');
    }
  }

  detonateStrike(s, game) {
    const fx = game.effects;
    fx?.ring(s.x, s.y, {
      startRadius: s.radius * 0.3,
      endRadius: s.radius + 16,
      life: 0.4,
      width: 7,
      color: '249, 115, 22',
    });
    fx?.burst(s.x, s.y, {
      count: 14,
      colors: ['#f97316', '#fde68a', '#ef4444', '#ffffff'],
      speed: [70, 300],
      life: [0.25, 0.55],
      size: [2, 5],
      type: 'spark',
    });
    fx?.shake(7);
    game.audio?.play('zoneBoom');

    const dmg = Number.isFinite(s.damage) ? clamp(s.damage, 0, 30) : 0;
    const players =
      typeof game.getPlayers === 'function' ? game.getPlayers() : game.player ? [game.player] : [];
    for (const p of players) {
      if (!p || p.dead) continue;
      if (Math.hypot(p.x - s.x, p.y - s.y) <= s.radius + p.radius * 0.4) {
        p.takeDamage(dmg, game, { source: 'chaos' });
      }
    }
    if (Array.isArray(game.enemies)) {
      for (const e of game.enemies) {
        if (e.dead) continue;
        if (Math.hypot(e.x - s.x, e.y - s.y) <= s.radius + e.radius * 0.5) {
          e.takeDamage(18, game, { source: 'chaos' });
        }
      }
    }
  }
}

export const _chaosInternal = { rand, STAT_CAPS };
