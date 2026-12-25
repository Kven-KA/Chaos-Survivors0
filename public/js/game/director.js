// AI Chaos Director: общий (сервер + клиент) реестр разрешённых эффектов,
// строгая валидация ответа ИИ, детерминированный MIX и fallback.
//
// Безопасность:
//  - ИИ никогда не исполняет код: допустимы только ID из DIRECTOR_EFFECTS и
//    числовые параметры в пределах реестра;
//  - строки очищаются от управляющих символов и угловых скобок;
//  - результат проверяется на конечность чисел, лимиты количества эффектов,
//    длительность/периодичность и совместимость.

import {
  CHAOS_LIMITS,
  CHAOS_MODIFIER_KEYS,
  CHAOS_STRIKE_KEYS,
  DEFAULT_CHAOS_MODIFIERS,
  LOCAL_CHAOS_EVENTS,
} from './chaos.js';

export const DIRECTOR_LIMITS = {
  promptMaxLength: 500,
  promptMinLength: 1,
  maxEffects: 6,
  titleMax: 48,
  descriptionMax: 180,
  mixNoteMax: 140,
  maxMixNotes: 10,
  duration: [8, 30],
  warning: [1.2, 3],
  defaultDuration: 14,
  defaultWarning: 1.6,
  maxOutputBytes: 12000,
};

export const DIRECTOR_CATEGORIES = [
  'enemy',
  'wave',
  'boss',
  'arena',
  'chaosEvent',
  'spawn',
  'reward',
  'survival',
];

// Allowlist эффектов. Каждый эффект: id, category, name, description, icon,
// params (диапазоны/значения по умолчанию), duration/periodicity (границы),
// compatibility (конфликты и правило разрешения) и keywords (fallback/MIX).
// Все числовые ключи params входят в CHAOS_LIMITS и применяются существующим
// ChaosManager — новых механик ИИ не создаёт.
export const DIRECTOR_EFFECTS = [
  {
    id: 'enemy-frenzy',
    category: 'enemy',
    name: 'Ярость орды',
    description: 'Враги быстрее и больнее, но опыт щедрее.',
    icon: '☠',
    params: {
      enemySpeedMul: { min: 1.05, max: 1.4, default: 1.18 },
      enemyDamageMul: { min: 1.05, max: 1.45, default: 1.12 },
      xpMul: { min: 1.05, max: 1.4, default: 1.15 },
    },
    duration: [10, 24],
    periodicity: [20, 60],
    defaultPeriodicity: 30,
    periodic: false,
    compatibility: { conflictsWith: ['calm-horde'], resolution: 'balance' },
    keywords: ['ярост', 'быстр', 'скор', 'frenzy', 'fast', 'speed', 'rage', 'агресс', 'натиск'],
  },
  {
    id: 'calm-horde',
    category: 'enemy',
    name: 'Затишье орды',
    description: 'Враги медленнее и слабее, приходят реже.',
    icon: '☁',
    params: {
      enemySpeedMul: { min: 0.65, max: 0.95, default: 0.85 },
      enemyDamageMul: { min: 0.65, max: 0.95, default: 0.88 },
      spawnIntervalMul: { min: 1.05, max: 1.5, default: 1.2 },
    },
    duration: [10, 24],
    periodicity: [24, 70],
    defaultPeriodicity: 40,
    periodic: false,
    compatibility: { conflictsWith: ['enemy-frenzy', 'rapid-waves'], resolution: 'balance' },
    keywords: ['затишь', 'медлен', 'спокой', 'calm', 'slow', 'тих', 'передыш', 'отдых'],
  },
  {
    id: 'iron-horde',
    category: 'enemy',
    name: 'Железная орда',
    description: 'Враги прочнее, но бьют чуть слабее.',
    icon: '⛨',
    params: {
      enemyHpMul: { min: 1.05, max: 1.45, default: 1.2 },
      enemyDamageMul: { min: 0.85, max: 1.1, default: 0.95 },
    },
    duration: [10, 26],
    periodicity: [24, 70],
    defaultPeriodicity: 35,
    periodic: false,
    compatibility: { conflictsWith: ['glass-horde'], resolution: 'balance' },
    keywords: ['брон', 'желез', 'прочн', 'крепк', 'танк', 'armor', 'tough', 'hp', 'живуч'],
  },
  {
    id: 'glass-horde',
    category: 'enemy',
    name: 'Стеклянная орда',
    description: 'Враги хрупкие, но заметно быстрее.',
    icon: '♦',
    params: {
      enemyHpMul: { min: 0.65, max: 0.95, default: 0.82 },
      enemySpeedMul: { min: 1.05, max: 1.3, default: 1.12 },
    },
    duration: [10, 24],
    periodicity: [20, 60],
    defaultPeriodicity: 30,
    periodic: false,
    compatibility: { conflictsWith: ['iron-horde'], resolution: 'balance' },
    keywords: ['хрупк', 'стекл', 'слаб', 'glass', 'fragile', 'быстр', 'speed'],
  },
  {
    id: 'rapid-waves',
    category: 'wave',
    name: 'Плотный поток',
    description: 'Волны наступают чаще, но опыт растёт.',
    icon: '≋',
    params: {
      spawnIntervalMul: { min: 0.65, max: 0.92, default: 0.8 },
      xpMul: { min: 1.05, max: 1.5, default: 1.15 },
    },
    duration: [10, 24],
    periodicity: [18, 50],
    defaultPeriodicity: 25,
    periodic: false,
    compatibility: { conflictsWith: ['calm-horde', 'breathing-room'], resolution: 'balance' },
    keywords: ['волн', 'поток', 'чащ', 'спавн', 'много', 'wave', 'horde', 'swarm', 'spawn', 'толп'],
  },
  {
    id: 'breathing-room',
    category: 'wave',
    name: 'Передышка',
    description: 'Волны приходят реже, враги бьют слабее.',
    icon: '≈',
    params: {
      spawnIntervalMul: { min: 1.08, max: 1.5, default: 1.25 },
      enemyDamageMul: { min: 0.7, max: 0.95, default: 0.85 },
    },
    duration: [10, 26],
    periodicity: [26, 70],
    defaultPeriodicity: 40,
    periodic: false,
    compatibility: { conflictsWith: ['rapid-waves'], resolution: 'balance' },
    keywords: ['передыш', 'реже', 'пауз', 'отдых', 'break', 'breathe', 'меньше волн', 'спокой'],
  },
  {
    id: 'boss-might',
    category: 'boss',
    name: 'Мощь боссов',
    description: 'Боссы и элита крепче и злее, но опыт щедрее.',
    icon: '♛',
    params: {
      enemyHpMul: { min: 1.1, max: 1.45, default: 1.25 },
      enemyDamageMul: { min: 1.05, max: 1.35, default: 1.15 },
      xpMul: { min: 1.15, max: 1.8, default: 1.4 },
    },
    duration: [12, 30],
    periodicity: [30, 80],
    defaultPeriodicity: 45,
    periodic: false,
    compatibility: { conflictsWith: [], resolution: 'balance' },
    keywords: ['босс', 'элит', 'boss', 'elite', 'лорд', 'владык', 'гигант'],
  },
  {
    id: 'meteor-rain',
    category: 'arena',
    name: 'Метеоритный дождь',
    description: 'Хаос бомбардирует арену. Круги — телеграфы: успейте уйти!',
    icon: '☄',
    params: {
      strikeInterval: { min: 1.2, max: 2.6, default: 1.8 },
      strikeDamage: { min: 8, max: 22, default: 14 },
      strikeRadius: { min: 55, max: 110, default: 80 },
      strikeCount: { min: 1, max: 3, default: 2 },
    },
    duration: [10, 24],
    periodicity: [2, 8],
    defaultPeriodicity: 3,
    periodic: true,
    compatibility: { conflictsWith: [], resolution: 'balance' },
    keywords: ['метеор', 'бомб', 'удар', 'арен', 'огонь', 'meteor', 'bomb', 'strike', 'дожд', 'взрыв'],
  },
  {
    id: 'stable-ground',
    category: 'arena',
    name: 'Твёрдая земля',
    description: 'Вы подвижнее, а враги чуть медленнее.',
    icon: '⛰',
    params: {
      playerSpeedMul: { min: 1.03, max: 1.2, default: 1.08 },
      enemySpeedMul: { min: 0.85, max: 1.0, default: 0.95 },
    },
    duration: [10, 26],
    periodicity: [24, 70],
    defaultPeriodicity: 35,
    periodic: false,
    compatibility: { conflictsWith: [], resolution: 'balance' },
    keywords: ['земл', 'арен', 'простран', 'ground', 'arena', 'манёвр', 'маневр'],
  },
  {
    id: 'battle-frenzy',
    category: 'chaosEvent',
    name: 'Безумие битвы',
    description: 'Ваш урон и скорость атаки растут, но враги бьют сильнее.',
    icon: '⚡',
    params: {
      playerDamageMul: { min: 1.1, max: 1.45, default: 1.25 },
      playerAttackSpeedMul: { min: 1.05, max: 1.3, default: 1.15 },
      enemyDamageMul: { min: 1.05, max: 1.25, default: 1.12 },
    },
    duration: [10, 24],
    periodicity: [18, 50],
    defaultPeriodicity: 25,
    periodic: false,
    compatibility: { conflictsWith: [], resolution: 'balance' },
    keywords: ['битв', 'безум', 'ярост', 'урон', 'атак', 'frenzy', 'damage', 'dps', 'бой'],
  },
  {
    id: 'great-hunt',
    category: 'chaosEvent',
    name: 'Великая охота',
    description: 'Орда несётся на вас, но и ваш удар весомее, а опыт богаче.',
    icon: '☠',
    params: {
      enemySpeedMul: { min: 1.08, max: 1.3, default: 1.18 },
      playerDamageMul: { min: 1.05, max: 1.25, default: 1.12 },
      spawnIntervalMul: { min: 1.05, max: 1.3, default: 1.12 },
      xpMul: { min: 1.1, max: 1.5, default: 1.2 },
    },
    duration: [10, 24],
    periodicity: [20, 60],
    defaultPeriodicity: 30,
    periodic: false,
    compatibility: { conflictsWith: [], resolution: 'balance' },
    keywords: ['охота', 'hunt', 'погон', 'орда', 'набег', 'рейд'],
  },
  {
    id: 'swarm-tide',
    category: 'spawn',
    name: 'Волна роя',
    description: 'Враги появляются чаще, но опыта падает больше.',
    icon: '⁂',
    params: {
      spawnIntervalMul: { min: 0.65, max: 0.9, default: 0.78 },
      enemySpeedMul: { min: 0.9, max: 1.15, default: 1.02 },
      xpMul: { min: 1.05, max: 1.4, default: 1.1 },
    },
    duration: [10, 24],
    periodicity: [16, 45],
    defaultPeriodicity: 22,
    periodic: false,
    compatibility: { conflictsWith: [], resolution: 'balance' },
    keywords: ['рой', 'толп', 'много', 'спавн', 'swarm', 'spawn', 'орда', 'наплыв'],
  },
  {
    id: 'chaos-gift',
    category: 'reward',
    name: 'Дар Хаоса',
    description: 'Опыт льётся рекой, но враги крепче.',
    icon: '✦',
    params: {
      xpMul: { min: 1.2, max: 1.85, default: 1.5 },
      enemyHpMul: { min: 1.05, max: 1.25, default: 1.1 },
    },
    duration: [10, 26],
    periodicity: [20, 60],
    defaultPeriodicity: 30,
    periodic: false,
    compatibility: { conflictsWith: [], resolution: 'balance' },
    keywords: ['опыт', 'xp', 'награда', 'reward', 'дар', 'gift', 'бонус', 'прокач'],
  },
  {
    id: 'power-surge',
    category: 'reward',
    name: 'Прилив силы',
    description: 'Ваш урон и скорость атаки выше, враги немного крепче.',
    icon: '★',
    params: {
      playerDamageMul: { min: 1.1, max: 1.4, default: 1.25 },
      playerAttackSpeedMul: { min: 1.05, max: 1.25, default: 1.12 },
      enemyHpMul: { min: 1.05, max: 1.2, default: 1.08 },
    },
    duration: [10, 24],
    periodicity: [18, 50],
    defaultPeriodicity: 25,
    periodic: false,
    compatibility: { conflictsWith: [], resolution: 'balance' },
    keywords: ['сил', 'урон', 'прокач', 'power', 'damage', 'buff', 'усилен', 'могущество'],
  },
  {
    id: 'adrenaline',
    category: 'survival',
    name: 'Адреналин',
    description: 'Вы быстрее двигаетесь и атакуете.',
    icon: '➤',
    params: {
      playerSpeedMul: { min: 1.08, max: 1.32, default: 1.18 },
      playerAttackSpeedMul: { min: 1.05, max: 1.25, default: 1.12 },
    },
    duration: [10, 24],
    periodicity: [18, 50],
    defaultPeriodicity: 25,
    periodic: false,
    compatibility: { conflictsWith: [], resolution: 'balance' },
    keywords: ['скорост', 'бег', 'уворот', 'выжив', 'adrenaline', 'speed', 'survive', 'движ'],
  },
  {
    id: 'heavy-steps',
    category: 'survival',
    name: 'Тяжёлая поступь',
    description: 'Все двигаются медленнее, орда наступает реже.',
    icon: '⛰',
    params: {
      playerSpeedMul: { min: 0.8, max: 0.95, default: 0.88 },
      enemySpeedMul: { min: 0.78, max: 0.95, default: 0.86 },
      spawnIntervalMul: { min: 0.85, max: 1.05, default: 0.95 },
    },
    duration: [10, 24],
    periodicity: [22, 60],
    defaultPeriodicity: 35,
    periodic: false,
    compatibility: { conflictsWith: [], resolution: 'balance' },
    keywords: ['тяжел', 'поступ', 'замедл', 'тяж', 'heavy', 'slow', 'груз'],
  },
  {
    id: 'last-stand',
    category: 'survival',
    name: 'Последний рубеж',
    description: 'Опаснее и быстрее, но ваш урон и опыт выше.',
    icon: '✚',
    params: {
      playerDamageMul: { min: 1.15, max: 1.45, default: 1.3 },
      enemySpeedMul: { min: 1.05, max: 1.25, default: 1.12 },
      xpMul: { min: 1.05, max: 1.4, default: 1.15 },
    },
    duration: [10, 24],
    periodicity: [20, 60],
    defaultPeriodicity: 30,
    periodic: false,
    compatibility: { conflictsWith: [], resolution: 'balance' },
    keywords: ['последн', 'рубеж', 'risk', 'риск', 'выжив', 'last', 'stand', 'смел'],
  },
];

export const DIRECTOR_EFFECT_BY_ID = Object.freeze(
  Object.fromEntries(DIRECTOR_EFFECTS.map((e) => [e.id, e]))
);

export const DIRECTOR_MODIFIER_KEYS = [...CHAOS_MODIFIER_KEYS, ...CHAOS_STRIKE_KEYS];

function cleanText(value, maxLen) {
  if (typeof value !== 'string') return '';
  return Array.from(
    value
      .replace(/[\u0000-\u001f\u007f<>]/g, '')
      .replace(/\u200b|\u200c|\u200d|\ufeff/g, '')
      .trim()
  )
    .slice(0, maxLen)
    .join('');
}

function round3(value) {
  return Math.round(value * 1000) / 1000;
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

// Строгая проверка идеи игрока. Возвращает { ok, prompt } или { ok:false, error }.
// Инъекции и слишком длинные строки отклоняются, остальное санитизируется.
export function sanitizeDirectorPrompt(raw) {
  if (typeof raw !== 'string') return { ok: false, error: 'bad_prompt' };
  if (raw.length > DIRECTOR_LIMITS.promptMaxLength) {
    return { ok: false, error: 'prompt_too_long' };
  }
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(raw)) {
    return { ok: false, error: 'prompt_control_chars' };
  }
  const normalized = raw.replace(/\r\n?/g, '\n').replace(/[ \t]+/g, ' ').trim();
  // Явные признаки prompt-injection / кода / разметки отклоняем.
  const suspicious =
    /(?:<\s*\/?\s*script|javascript\s*:|onerror\s*=|onload\s*=|ignore\s+(?:all|previous|above)|system\s*:|assistant\s*:|```|<\s*\/?\s*(?:iframe|img|svg)|process\.env|require\s*\(|import\s*\(|;\s*drop\s+table|--\s*$)/i;
  if (suspicious.test(normalized)) return { ok: false, error: 'prompt_rejected' };
  const clean = normalized
    .replace(/[<>`]/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  if (!clean || clean.length < DIRECTOR_LIMITS.promptMinLength) {
    return { ok: false, error: 'prompt_empty' };
  }
  if (clean.length > DIRECTOR_LIMITS.promptMaxLength) {
    return { ok: false, error: 'prompt_too_long' };
  }
  return { ok: true, prompt: clean };
}

// Валидация одного эффекта из недоверенного ответа модели.
export function validateDirectorEffect(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  if (typeof raw.id !== 'string') return null;
  const def = Object.prototype.hasOwnProperty.call(DIRECTOR_EFFECT_BY_ID, raw.id)
    ? DIRECTOR_EFFECT_BY_ID[raw.id]
    : null;
  if (!def || !def.params) return null;

  const rawParams =
    raw.params === undefined ? {} : raw.params && typeof raw.params === 'object' && !Array.isArray(raw.params)
      ? raw.params
      : null;
  if (!rawParams) return null;

  const allowedKeys = Object.keys(def.params);
  for (const key of Object.keys(rawParams)) {
    if (!allowedKeys.includes(key)) return null;
  }

  const params = {};
  for (const key of allowedKeys) {
    const spec = def.params[key];
    const rawValue = rawParams[key];
    if (rawValue === undefined) {
      params[key] = spec.default;
      continue;
    }
    if (typeof rawValue !== 'number' || !Number.isFinite(rawValue)) return null;
    if (rawValue < spec.min || rawValue > spec.max) return null;
    params[key] = round3(rawValue);
  }

  let duration = clamp(16, def.duration[0], def.duration[1]);
  if (raw.duration !== undefined) {
    if (typeof raw.duration !== 'number' || !Number.isFinite(raw.duration)) return null;
    if (raw.duration < def.duration[0] || raw.duration > def.duration[1]) return null;
    duration = round3(raw.duration);
  }
  if (duration < DIRECTOR_LIMITS.duration[0] || duration > DIRECTOR_LIMITS.duration[1]) return null;

  let periodicity = def.defaultPeriodicity;
  if (raw.periodicity !== undefined) {
    if (typeof raw.periodicity !== 'number' || !Number.isFinite(raw.periodicity)) return null;
    if (raw.periodicity < def.periodicity[0] || raw.periodicity > def.periodicity[1]) return null;
    periodicity = round3(raw.periodicity);
  }

  return {
    id: def.id,
    category: def.category,
    name: def.name,
    description: def.description,
    icon: def.icon,
    params,
    duration,
    periodicity,
    periodic: !!def.periodic,
  };
}

// Валидация всего JSON-ответа модели. Любое нарушение схемы → null.
export function validateDirectorOutput(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const title = cleanText(raw.title, DIRECTOR_LIMITS.titleMax);
  const description = cleanText(raw.description, DIRECTOR_LIMITS.descriptionMax);
  if (!title || !description) return null;
  if (!Array.isArray(raw.effects) || raw.effects.length < 1 || raw.effects.length > DIRECTOR_LIMITS.maxEffects) {
    return null;
  }
  const effects = [];
  for (const item of raw.effects) {
    const clean = validateDirectorEffect(item);
    if (!clean) return null;
    effects.push(clean);
  }
  let mix = [];
  if (raw.mix !== undefined) {
    if (!Array.isArray(raw.mix) || raw.mix.length > DIRECTOR_LIMITS.maxMixNotes) return null;
    mix = raw.mix
      .map((note) => cleanText(note, DIRECTOR_LIMITS.mixNoteMax))
      .filter(Boolean);
  }
  return { title, description, effects, mix };
}

function averageNumbers(a, b) {
  return round3((a + b) / 2);
}

// Детерминированный MIX: объединяет одинаковые эффекты, сохраняет
// несовместимые отдельно и сглаживает противоречия по правилу compatibility.
export function mixDirectorEffects(effects) {
  const sequence = [];
  const byId = new Map();
  const notes = [];

  for (const effect of effects) {
    const def = DIRECTOR_EFFECT_BY_ID[effect.id];
    if (!def) continue;
    if (!byId.has(effect.id)) {
      const copy = {
        ...effect,
        params: { ...effect.params },
        mergedFrom: 1,
        conflictWith: [],
      };
      byId.set(effect.id, copy);
      sequence.push(copy);
    } else {
      const existing = byId.get(effect.id);
      for (const key of Object.keys(existing.params)) {
        const spec = def.params[key];
        const merged = averageNumbers(existing.params[key], effect.params[key]);
        existing.params[key] = clamp(merged, spec.min, spec.max);
      }
      existing.mergedFrom += 1;
      existing.duration = round3((existing.duration + effect.duration) / 2);
      notes.push(`Идеи для «${def.name}» объединены (${existing.mergedFrom}).`);
    }
  }

  for (let i = 0; i < sequence.length; i++) {
    const a = sequence[i];
    const defA = DIRECTOR_EFFECT_BY_ID[a.id];
    for (let j = i + 1; j < sequence.length; j++) {
      const b = sequence[j];
      if (!defA.compatibility.conflictsWith.includes(b.id)) continue;
      const defB = DIRECTOR_EFFECT_BY_ID[b.id];
      const changed = [];
      for (const key of Object.keys(a.params)) {
        if (!(key in b.params)) continue;
        const specA = defA.params[key];
        const specB = defB.params[key];
        const beforeA = a.params[key];
        const beforeB = b.params[key];
        a.params[key] = clamp(round3(1 + (beforeA - 1) * 0.5), specA.min, specA.max);
        b.params[key] = clamp(round3(1 + (beforeB - 1) * 0.5), specB.min, specB.max);
        changed.push(`${key}: ${beforeA}→${a.params[key]} / ${beforeB}→${b.params[key]}`);
      }
      if (!a.conflictWith.includes(b.id)) a.conflictWith.push(b.id);
      if (!b.conflictWith.includes(a.id)) b.conflictWith.push(a.id);
      notes.push(
        `Противоречие «${defA.name}» ↔ «${defB.name}» сбалансировано (${changed.join('; ') || 'сохранены раздельно'}).`
      );
    }
  }

  const modifiers = { ...DEFAULT_CHAOS_MODIFIERS };
  let duration = 0;

  for (const effect of sequence) {
    duration = Math.max(duration, effect.duration);
    const def = DIRECTOR_EFFECT_BY_ID[effect.id];
    for (const [key, value] of Object.entries(effect.params)) {
      if (CHAOS_STRIKE_KEYS.includes(key)) {
        if (key === 'strikeInterval') {
          if (modifiers.strikeInterval <= 0 || value < modifiers.strikeInterval) modifiers.strikeInterval = value;
        } else if (key === 'strikeDamage') {
          modifiers.strikeDamage = Math.max(modifiers.strikeDamage, value);
        } else if (key === 'strikeRadius') {
          modifiers.strikeRadius = Math.max(modifiers.strikeRadius, value);
        } else if (key === 'strikeCount') {
          modifiers.strikeCount = Math.max(modifiers.strikeCount, Math.round(value));
        }
      } else {
        modifiers[key] = clamp((modifiers[key] || 1) * value, CHAOS_LIMITS[key][0], CHAOS_LIMITS[key][1]);
      }
      void def;
    }
  }

  for (const key of CHAOS_MODIFIER_KEYS) {
    if (!Number.isFinite(modifiers[key])) modifiers[key] = 1;
    modifiers[key] = round3(clamp(modifiers[key], CHAOS_LIMITS[key][0], CHAOS_LIMITS[key][1]));
  }
  for (const key of CHAOS_STRIKE_KEYS) {
    if (!Number.isFinite(modifiers[key])) modifiers[key] = 0;
    modifiers[key] = round3(clamp(modifiers[key], CHAOS_LIMITS[key][0], CHAOS_LIMITS[key][1]));
  }
  if (modifiers.strikeInterval <= 0) {
    modifiers.strikeDamage = 0;
    modifiers.strikeRadius = 0;
    modifiers.strikeCount = 0;
  } else if (modifiers.strikeCount > 0) {
    modifiers.strikeCount = Math.max(1, Math.round(modifiers.strikeCount));
    modifiers.strikeInterval = clamp(modifiers.strikeInterval, 0.35, 3);
    modifiers.strikeRadius = modifiers.strikeRadius > 0 ? modifiers.strikeRadius : 55;
  }

  const cleanEffects = sequence.map((e) => ({
    id: e.id,
    category: e.category,
    name: e.name,
    description: e.description,
    icon: e.icon,
    params: { ...e.params },
    duration: round3(clamp(e.duration, DIRECTOR_LIMITS.duration[0], DIRECTOR_LIMITS.duration[1])),
    periodicity: e.periodicity,
    periodic: !!e.periodic,
    mergedFrom: e.mergedFrom,
    conflictWith: [...e.conflictWith],
  }));

  return {
    effects: cleanEffects,
    modifiers,
    duration: round3(clamp(duration || DIRECTOR_LIMITS.defaultDuration, DIRECTOR_LIMITS.duration[0], DIRECTOR_LIMITS.duration[1])),
    notes,
  };
}

// Канонический результат Director для рассылки клиентам и кэширования.
export function composeDirectorResult(validated, meta = {}) {
  if (!validated) return null;
  const mixed = mixDirectorEffects(validated.effects);
  const mix = [...(validated.mix || []), ...mixed.notes].slice(0, DIRECTOR_LIMITS.maxMixNotes);
  const result = {
    title: cleanText(validated.title, DIRECTOR_LIMITS.titleMax),
    description: cleanText(validated.description, DIRECTOR_LIMITS.descriptionMax),
    icon: '✦',
    color: '192, 132, 252',
    duration: mixed.duration,
    warning: DIRECTOR_LIMITS.defaultWarning,
    modifiers: mixed.modifiers,
    effects: mixed.effects,
    mix,
    source: meta.source || (meta.aiGenerated ? 'ai' : 'fallback'),
    aiGenerated: !!meta.aiGenerated,
    provider: meta.provider || 'fallback',
  };
  if (meta.fallbackReason) result.fallbackReason = String(meta.fallbackReason).slice(0, 120);
  return result;
}

function hashString(text) {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

// Детерминированный fallback из существующих механик Chaos (без участия ИИ).
export function buildFallbackResult(prompts = [], reason = 'ai_unavailable') {
  const list = Array.isArray(prompts) ? prompts.filter((p) => typeof p === 'string') : [];
  const joined = list.join('\n').toLowerCase();
  const hash = hashString(joined || 'chaos');

  const matched = [];
  for (const def of DIRECTOR_EFFECTS) {
    if (matched.length >= 2) break;
    if (def.keywords.some((kw) => joined.includes(kw))) matched.push(def);
  }
  let cursor = 0;
  while (matched.length < 2 && cursor < DIRECTOR_EFFECTS.length * 2) {
    const def = DIRECTOR_EFFECTS[(hash + cursor * 5) % DIRECTOR_EFFECTS.length];
    if (!matched.includes(def)) matched.push(def);
    cursor += 1;
  }

  const local = LOCAL_CHAOS_EVENTS[hash % LOCAL_CHAOS_EVENTS.length];
  const effects = matched.slice(0, 2).map((def) => ({
    id: def.id,
    params: Object.fromEntries(Object.entries(def.params).map(([k, spec]) => [k, spec.default])),
    duration: clamp(16, def.duration[0], def.duration[1]),
    periodicity: def.defaultPeriodicity,
  }));

  const validated = validateDirectorOutput({
    title: 'Запасной Хаос',
    description: `ИИ недоступен — включён штатный запасной сценарий из существующих механик Хаоса (${local.name}).`,
    effects,
    mix: [`Запасной сценарий выбран детерминированно из локальных событий Chaos.`],
  });
  const result = composeDirectorResult(validated || {
    title: 'Запасной Хаос',
    description: 'ИИ недоступен — включён штатный запасной сценарий Хаоса.',
    effects: [
      {
        id: 'chaos-gift',
        params: { xpMul: 1.5, enemyHpMul: 1.1 },
        duration: 16,
        periodicity: 30,
      },
    ],
    mix: [],
  }, {
    source: 'fallback',
    aiGenerated: false,
    provider: 'fallback',
    fallbackReason: reason,
  });
  return result;
}

export function isDirectorMode(mode, endless) {
  return mode === 'chaos' && endless === true;
}

export function describeEffectCatalog() {
  return DIRECTOR_EFFECTS.map((e) => {
    const params = Object.entries(e.params)
      .map(([k, s]) => `${k}:${s.min}..${s.max}`)
      .join(', ');
    return `${e.id} [${e.category}] ${e.name} (${params}; duration ${e.duration[0]}..${e.duration[1]})`;
  });
}

