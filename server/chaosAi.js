// Chaos Prompt AI: генерация событий Хаоса через внешнего провайдера
// (Gemini / облачный OpenAI-совместимый / локальный) с жёсткой валидацией,
// лимитами параметров и детерминированным fallback на локальные события.
//
// Безопасность:
//  - API-ключи читаются ТОЛЬКО из переменных окружения сервера;
//  - ответ модели никогда не исполняется как код — только JSON-данные,
//    прошедшие validateChaosEvent() с белым списком полей и числовыми лимитами;
//  - при любой ошибке/таймауте/невалидном ответе используется локальное событие.

import {
  validateChaosEvent,
  LOCAL_CHAOS_EVENTS,
  CHAOS_LIMITS,
  CHAOS_MODIFIER_KEYS,
  CHAOS_STRIKE_KEYS,
} from '../public/js/game/chaos.js';

export const CHAOS_CONTEXT_LIMITS = {
  wave: [1, 100000],
  time: [0, 1e7],
  recent: 4,
  textLen: 64,
};

function clampNum(value, [min, max], fallback) {
  if (!Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

function cleanToken(value, maxLen = CHAOS_CONTEXT_LIMITS.textLen) {
  if (typeof value !== 'string') return '';
  return Array.from(
    value
      .replace(/[\u0000-\u001f\u007f<>]/g, '')
      .trim()
  )
    .slice(0, maxLen)
    .join('');
}

export function sanitizeChaosContext(raw) {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const recentSource = Array.isArray(src.recent) ? src.recent.slice(-CHAOS_CONTEXT_LIMITS.recent) : [];
  return {
    wave: Math.round(clampNum(src.wave, CHAOS_CONTEXT_LIMITS.wave, 1)),
    time: Math.round(clampNum(src.time, CHAOS_CONTEXT_LIMITS.time, 0) * 10) / 10,
    recent: recentSource.map((item) => cleanToken(String(item ?? ''), 40)).filter(Boolean),
    active: typeof src.active === 'string' ? cleanToken(src.active, 40) || null : null,
  };
}

// JSON-схема ответа — используется и в промпте, и в тестах.
export const CHAOS_EVENT_SCHEMA = {
  type: 'object',
  required: ['id', 'name', 'description', 'duration', 'warning', 'modifiers'],
  properties: {
    id: 'string slug [a-z0-9_-], <=32',
    name: 'string <=48',
    description: 'string <=160',
    icon: 'string <=4 (emoji/symbol)',
    color: 'string "r, g, b" 0..255',
    duration: `number ${CHAOS_LIMITS.duration[0]}..${CHAOS_LIMITS.duration[1]}`,
    warning: `number ${CHAOS_LIMITS.warning[0]}..${CHAOS_LIMITS.warning[1]}`,
    modifiers: Object.fromEntries(
      [...CHAOS_MODIFIER_KEYS, ...CHAOS_STRIKE_KEYS].map((key) => [
        key,
        `number ${CHAOS_LIMITS[key][0]}..${CHAOS_LIMITS[key][1]}`,
      ])
    ),
  },
};

export function buildChaosPrompt(context) {
  const ctx = sanitizeChaosContext(context);
  return [
    'Ты — Chaos Prompt AI для игры Chaos Survivors (2D top-down survival).',
    'Придумай ОДНО временное событие-модификатор на русском языке для режима Chaos Mode.',
    'Событие должно быть честным и читаемым: у него есть предвестник (warning), длительность и модификаторы.',
    'Не придумывай новых полей и не пиши код. Ответь СТРОГО одним JSON-объектом без пояснений.',
    '',
    'Схема ответа:',
    JSON.stringify(CHAOS_EVENT_SCHEMA),
    '',
    'Ограничения:',
    `- duration: ${CHAOS_LIMITS.duration[0]}..${CHAOS_LIMITS.duration[1]} секунд, warning: ${CHAOS_LIMITS.warning[0]}..${CHAOS_LIMITS.warning[1]} секунд.`,
    '- modifiers: множители около 1 (например 1.15), 0.8 — ослабление; strikeInterval=0 если удары не нужны.',
    '- Балансируй: если усиливаешь врагов, дай игроку бонус (урон/опыт), и наоборот.',
    `- Не повторяй недавние события: ${ctx.recent.length ? ctx.recent.join(', ') : '(нет)'}.`,
    '',
    `Контекст боя: волна ${ctx.wave}, время ${ctx.time} с, активное событие: ${ctx.active || 'нет'}.`,
  ].join('\n');
}

// Достаёт JSON-объект из ответа модели без eval. Возвращает null при ошибке.
export function parseModelJson(text) {
  if (typeof text !== 'string') return null;
  let s = text.trim();
  if (!s) return null;
  const fence = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) s = fence[1].trim();
  if (!s.startsWith('{')) {
    const start = s.indexOf('{');
    const end = s.lastIndexOf('}');
    if (start < 0 || end <= start) return null;
    s = s.slice(start, end + 1);
  }
  if (s.length > 12000) return null;
  try {
    const parsed = JSON.parse(s);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export class LocalProvider {
  constructor(opts = {}) {
    this.name = 'local';
    this.rng = typeof opts.rng === 'function' ? opts.rng : Math.random;
  }

  async generate(context) {
    const ctx = sanitizeChaosContext(context);
    const pool = LOCAL_CHAOS_EVENTS.filter((e) => !ctx.recent.includes(e.id));
    const list = pool.length ? pool : LOCAL_CHAOS_EVENTS;
    const idx = Math.floor(this.rng() * list.length) % list.length;
    return { ...list[idx], source: 'local' };
  }
}

async function fetchWithTimeout(fetchImpl, url, options, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetchImpl(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

// Google Gemini (Generative Language API). Ключ — только из env.
export class GeminiProvider {
  constructor(opts = {}) {
    this.name = 'gemini';
    this.apiKey = opts.apiKey || '';
    this.model = opts.model || 'gemini-2.0-flash';
    this.baseUrl = (opts.baseUrl || 'https://generativelanguage.googleapis.com/v1beta').replace(/\/+$/, '');
    this.fetchImpl = opts.fetchImpl || globalThis.fetch;
    this.timeoutMs = opts.timeoutMs || 8000;
  }

  isConfigured() {
    return Boolean(this.apiKey && this.fetchImpl);
  }

  async generate(context) {
    if (!this.isConfigured()) throw new Error('Gemini provider is not configured');
    const prompt = buildChaosPrompt(context);
    const url = `${this.baseUrl}/models/${encodeURIComponent(this.model)}:generateContent`;
    const res = await fetchWithTimeout(
      this.fetchImpl,
      url,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': this.apiKey,
        },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.9,
            maxOutputTokens: 600,
            responseMimeType: 'application/json',
          },
        }),
      },
      this.timeoutMs
    );
    if (!res.ok) throw new Error(`Gemini HTTP ${res.status}`);
    const data = await res.json();
    const text = data?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('\n') || '';
    const parsed = parseModelJson(text);
    if (!parsed) throw new Error('Gemini returned invalid JSON');
    return parsed;
  }
}

// Облачный OpenAI-совместимый провайдер (любой /chat/completions endpoint).
export class CloudProvider {
  constructor(opts = {}) {
    this.name = 'cloud';
    this.apiKey = opts.apiKey || '';
    this.model = opts.model || 'gpt-4o-mini';
    this.baseUrl = (opts.baseUrl || 'https://api.openai.com/v1').replace(/\/+$/, '');
    this.fetchImpl = opts.fetchImpl || globalThis.fetch;
    this.timeoutMs = opts.timeoutMs || 8000;
  }

  isConfigured() {
    return Boolean(this.apiKey && this.fetchImpl);
  }

  async generate(context) {
    if (!this.isConfigured()) throw new Error('Cloud provider is not configured');
    const prompt = buildChaosPrompt(context);
    const res = await fetchWithTimeout(
      this.fetchImpl,
      `${this.baseUrl}/chat/completions`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify({
          model: this.model,
          temperature: 0.9,
          max_tokens: 600,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: 'Ты генерируешь только валидный JSON-объект события игры.' },
            { role: 'user', content: prompt },
          ],
        }),
      },
      this.timeoutMs
    );
    if (!res.ok) throw new Error(`Cloud AI HTTP ${res.status}`);
    const data = await res.json();
    const text = data?.choices?.[0]?.message?.content || '';
    const parsed = parseModelJson(text);
    if (!parsed) throw new Error('Cloud AI returned invalid JSON');
    return parsed;
  }
}

// Выбор провайдера по окружению. Ключи никогда не возвращаются наружу.
export function createProvider(env = process.env, fetchImpl = globalThis.fetch) {
  const requested = String(env.CHAOS_AI_PROVIDER || '').toLowerCase();
  if (requested === 'local' || requested === 'off' || requested === 'none') {
    return new LocalProvider();
  }

  const geminiKey = env.GEMINI_API_KEY || env.CHAOS_GEMINI_API_KEY || '';
  const cloudKey = env.CHAOS_AI_API_KEY || env.OPENAI_API_KEY || '';
  const cloudBase = env.CHAOS_AI_BASE_URL || env.OPENAI_BASE_URL || '';

  if (requested === 'gemini' || (!requested && geminiKey)) {
    return new GeminiProvider({
      apiKey: geminiKey,
      model: env.GEMINI_MODEL || env.CHAOS_AI_MODEL || 'gemini-2.0-flash',
      baseUrl: env.GEMINI_API_BASE || env.CHAOS_AI_BASE_URL || undefined,
      fetchImpl,
    });
  }
  if (requested === 'cloud' || requested === 'openai' || (!requested && (cloudKey || cloudBase))) {
    return new CloudProvider({
      apiKey: cloudKey,
      model: env.CHAOS_AI_MODEL || env.OPENAI_MODEL || 'gpt-4o-mini',
      baseUrl: cloudBase || undefined,
      fetchImpl,
    });
  }
  return new LocalProvider();
}

export class ChaosAiService {
  constructor(opts = {}) {
    this.env = opts.env || process.env;
    this.fetchImpl = opts.fetchImpl || globalThis.fetch;
    this.rng = typeof opts.rng === 'function' ? opts.rng : Math.random;
    this.provider =
      opts.provider ||
      createProvider(this.env, this.fetchImpl);
    this.local = new LocalProvider({ rng: this.rng });
    this.timeoutMs = opts.timeoutMs || 8500;
    this.lastSource = 'local';
    this.failures = 0;
  }

  info() {
    const name = this.provider?.name || 'local';
    return {
      provider: name,
      aiConfigured: typeof this.provider?.isConfigured === 'function' ? this.provider.isConfigured() : name !== 'local',
      fallback: 'local',
    };
  }

  async _generateLocal(context) {
    const raw = await this.local.generate(context);
    const clean = validateChaosEvent(raw);
    if (!clean) {
      // LOCAL_CHAOS_EVENTS заведомо валидны; это защита от повреждённого списка.
      return {
        ...validateChaosEvent(LOCAL_CHAOS_EVENTS[0]),
        source: 'local',
      };
    }
    return { ...clean, source: 'local' };
  }

  async generateEvent(rawContext) {
    const context = sanitizeChaosContext(rawContext);
    const provider = this.provider;
    if (!provider || provider.name === 'local') {
      this.lastSource = 'local';
      return this._generateLocal(context);
    }

    try {
      const work = Promise.resolve().then(() => provider.generate(context));
      const raw = await Promise.race([
        work,
        new Promise((_, reject) =>
          setTimeout(() => reject(new Error('Chaos AI timeout')), this.timeoutMs)
        ),
      ]);
      const clean = validateChaosEvent(raw);
      if (!clean) throw new Error('Chaos AI returned invalid event');
      const recent = context.recent || [];
      if (recent.includes(clean.id)) throw new Error('Chaos AI repeated a recent event');
      this.lastSource = provider.name || 'ai';
      return { ...clean, source: this.lastSource };
    } catch {
      this.failures += 1;
      this.lastSource = 'local';
      return this._generateLocal(context);
    }
  }
}

export const _internal = { clampNum, cleanToken, CHAOS_EVENT_SCHEMA };
