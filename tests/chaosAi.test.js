// Тесты Chaos Prompt AI: санитизация контекста, промпт, парсинг JSON,
// провайдеры (local / Gemini / cloud), env-конфигурация без утечки ключей,
// валидация ответа, fallback и таймаут.

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  sanitizeChaosContext,
  buildChaosPrompt,
  parseModelJson,
  CHAOS_EVENT_SCHEMA,
  LocalProvider,
  GeminiProvider,
  CloudProvider,
  createProvider,
  ChaosAiService,
  _internal,
} from '../server/chaosAi.js';
import { validateChaosEvent, CHAOS_LIMITS } from '../public/js/game/chaos.js';

const VALID_AI_EVENT = {
  id: 'ai-frenzy',
  name: 'Ярость ИИ',
  description: 'Враги быстрее, но опыта больше.',
  icon: '✦',
  color: '120, 200, 255',
  duration: 18,
  warning: 2,
  source: 'ignored',
  modifiers: {
    enemySpeedMul: 1.2,
    enemyDamageMul: 1.1,
    xpMul: 1.5,
  },
};

function geminiResponse(event) {
  return {
    ok: true,
    status: 200,
    json: async () => ({
      candidates: [{ content: { parts: [{ text: JSON.stringify(event) }] } }],
    }),
  };
}

function cloudResponse(event) {
  return {
    ok: true,
    status: 200,
    json: async () => ({
      choices: [{ message: { content: JSON.stringify(event) } }],
    }),
  };
}

test('sanitizeChaosContext: ограничивает волну, время, недавние события и текст', () => {
  const ctx = sanitizeChaosContext({
    wave: 999999999,
    time: -50,
    recent: ['a', '<b>bad</b>', null, 42, 'b', 'c', 'd', 'e', 'f'],
    active: '  event\u0000name  ',
  });
  assert.equal(ctx.wave, 100000);
  assert.equal(ctx.time, 0);
  assert.equal(ctx.recent.length, 4);
  for (const id of ctx.recent) {
    assert.equal(typeof id, 'string');
    assert.ok(!id.includes('<') && !id.includes('>'));
    assert.ok(id.length <= 40);
  }
  assert.equal(ctx.active, 'eventname');

  const bad = sanitizeChaosContext({ wave: NaN, time: Infinity, recent: 'nope', active: {} });
  assert.equal(bad.wave, 1);
  assert.equal(bad.time, 0);
  assert.deepEqual(bad.recent, []);
  assert.equal(bad.active, null);

  assert.deepEqual(sanitizeChaosContext(null), { wave: 1, time: 0, recent: [], active: null });
  assert.equal(sanitizeChaosContext([]).wave, 1);
  // Длинный контекст обрезается.
  const long = sanitizeChaosContext({ active: 'x'.repeat(200), recent: ['y'.repeat(200)] });
  assert.equal(long.active.length, 40);
  assert.equal(long.recent[0].length, 40);
  assert.ok(_internal.clampNum(Infinity, [0, 5], 2) === 2);
  assert.equal(_internal.cleanToken('<a>'), 'a');
});

test('buildChaosPrompt: содержит схему, лимиты, контекст и не содержит секретов', () => {
  const prompt = buildChaosPrompt({ wave: 7, time: 123.4, recent: ['blood-moon'], active: 'meteor-rain' });
  assert.ok(prompt.includes('Chaos Prompt AI'));
  assert.ok(prompt.includes('JSON'));
  assert.ok(prompt.includes('duration'));
  assert.ok(prompt.includes(`волна 7`));
  assert.ok(prompt.includes('123.4'));
  assert.ok(prompt.includes('blood-moon'));
  assert.ok(prompt.includes('meteor-rain'));
  assert.ok(prompt.includes(String(CHAOS_LIMITS.duration[0])));
  assert.ok(prompt.includes(String(CHAOS_LIMITS.duration[1])));
  assert.ok(Object.keys(CHAOS_EVENT_SCHEMA.properties).includes('modifiers'));
  assert.equal(CHAOS_EVENT_SCHEMA.required.includes('modifiers'), true);
  // Контекст санитизируется и внутри промпта.
  const hostile = buildChaosPrompt({ recent: ['<script>x</script>'] });
  assert.ok(!hostile.includes('<script>'));
});

test('parseModelJson: чистый JSON, markdown-блок, текст вокруг и отказ от мусора', () => {
  assert.deepEqual(parseModelJson('{"id":"a","x":1}'), { id: 'a', x: 1 });
  assert.deepEqual(parseModelJson('```json\n{"id":"b"}\n```'), { id: 'b' });
  assert.deepEqual(parseModelJson('Вот событие: {"id":"c"} — готово'), { id: 'c' });
  assert.equal(parseModelJson('not json'), null);
  assert.equal(parseModelJson('[1,2,3]'), null);
  assert.equal(parseModelJson('"string"'), null);
  assert.equal(parseModelJson(''), null);
  assert.equal(parseModelJson(null), null);
  assert.equal(parseModelJson(123), null);
  assert.equal(parseModelJson('{"broken":'), null);
  assert.equal(parseModelJson('{' + 'x'.repeat(13000) + '}'), null);
  // Никакого исполнения кода: eval-подобные строки просто не парсятся.
  assert.equal(parseModelJson('process.exit(1)'), null);
});

test('LocalProvider: выбирает событие из локального пула и избегает недавние', async () => {
  const p = new LocalProvider({ rng: () => 0 });
  const ev = await p.generate({ wave: 1, time: 0, recent: [] });
  assert.equal(ev.source, 'local');
  assert.ok(validateChaosEvent(ev));

  const avoided = await p.generate({ recent: ['blood-moon'] });
  assert.notEqual(avoided.id, 'blood-moon');
  assert.ok(validateChaosEvent(avoided));

  // Если исключить всё, пул всё равно не пустой.
  const allIds = [
    'blood-moon', 'battle-frenzy', 'heavy-steps', 'meteor-rain',
    'chaos-gift', 'great-hunt', 'crystal-power', 'calm-before-storm',
  ];
  const allRecent = await p.generate({ recent: allIds });
  assert.ok(allRecent && allRecent.id);
});

test('createProvider: выбор провайдера по env, ключи только из окружения', () => {
  const fakeFetch = async () => {
    throw new Error('not called');
  };
  assert.equal(createProvider({}, fakeFetch).name, 'local');
  assert.equal(createProvider({ CHAOS_AI_PROVIDER: 'local', GEMINI_API_KEY: 'k1' }, fakeFetch).name, 'local');
  assert.equal(createProvider({ CHAOS_AI_PROVIDER: 'off', GEMINI_API_KEY: 'k1' }, fakeFetch).name, 'local');

  const gemini = createProvider({ GEMINI_API_KEY: 'secret-gemini-key' }, fakeFetch);
  assert.ok(gemini instanceof GeminiProvider);
  assert.equal(gemini.name, 'gemini');
  assert.equal(gemini.apiKey, 'secret-gemini-key');
  assert.equal(gemini.isConfigured(), true);
  // Ключ не попадает в info().
  const svc = new ChaosAiService({ env: { GEMINI_API_KEY: 'secret-gemini-key' }, fetchImpl: fakeFetch });
  const info = svc.info();
  assert.equal(info.provider, 'gemini');
  assert.equal(info.aiConfigured, true);
  assert.equal(info.fallback, 'local');
  assert.ok(!JSON.stringify(info).includes('secret-gemini-key'));

  assert.equal(createProvider({ CHAOS_AI_PROVIDER: 'gemini' }, fakeFetch).name, 'gemini');
  assert.equal(createProvider({ CHAOS_AI_PROVIDER: 'gemini' }, fakeFetch).isConfigured(), false);

  const cloud = createProvider({ OPENAI_API_KEY: 'secret-cloud-key', CHAOS_AI_MODEL: 'my-model' }, fakeFetch);
  assert.ok(cloud instanceof CloudProvider);
  assert.equal(cloud.name, 'cloud');
  assert.equal(cloud.model, 'my-model');
  assert.equal(cloud.isConfigured(), true);

  const cloudByBase = createProvider({ CHAOS_AI_BASE_URL: 'https://example.test/v1' }, fakeFetch);
  assert.ok(cloudByBase instanceof CloudProvider);
  assert.equal(cloudByBase.isConfigured(), false);
  assert.equal(createProvider({ CHAOS_AI_PROVIDER: 'openai', CHAOS_AI_API_KEY: 'k' }, fakeFetch).name, 'cloud');
});

test('GeminiProvider: корректный запрос, парсинг ответа и ошибки', async () => {
  let captured = null;
  const fetchImpl = async (url, options) => {
    captured = { url, options };
    return geminiResponse(VALID_AI_EVENT);
  };
  const provider = new GeminiProvider({
    apiKey: 'secret-key',
    model: 'gemini-test',
    baseUrl: 'https://gemini.example/v1beta/',
    fetchImpl,
    timeoutMs: 200,
  });
  const result = await provider.generate({ wave: 3, time: 10, recent: [] });
  assert.equal(result.id, 'ai-frenzy');
  assert.ok(captured.url.startsWith('https://gemini.example/v1beta/models/gemini-test:generateContent'));
  assert.equal(captured.options.method, 'POST');
  assert.equal(captured.options.headers['x-goog-api-key'], 'secret-key');
  const body = JSON.parse(captured.options.body);
  assert.equal(body.contents[0].role, 'user');
  assert.ok(body.contents[0].parts[0].text.includes('волна 3'));
  assert.equal(body.generationConfig.responseMimeType, 'application/json');

  // Ответ без JSON — ошибка.
  const badJson = new GeminiProvider({
    apiKey: 'k',
    fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts: [{ text: 'не json' }] } }] }) }),
    timeoutMs: 200,
  });
  await assert.rejects(() => badJson.generate({}), /invalid JSON/);

  // HTTP-ошибка — исключение с кодом.
  const httpFail = new GeminiProvider({
    apiKey: 'k',
    fetchImpl: async () => ({ ok: false, status: 429, json: async () => ({}) }),
    timeoutMs: 200,
  });
  await assert.rejects(() => httpFail.generate({}), /Gemini HTTP 429/);

  // Без ключа провайдер не сконфигурирован.
  const noKey = new GeminiProvider({ apiKey: '', fetchImpl: async () => geminiResponse(VALID_AI_EVENT) });
  assert.equal(noKey.isConfigured(), false);
  await assert.rejects(() => noKey.generate({}), /not configured/);
});

test('CloudProvider: OpenAI-совместимый запрос, Bearer-заголовок и парсинг', async () => {
  let captured = null;
  const fetchImpl = async (url, options) => {
    captured = { url, options };
    return cloudResponse(VALID_AI_EVENT);
  };
  const provider = new CloudProvider({
    apiKey: 'cloud-secret',
    model: 'test-model',
    baseUrl: 'https://cloud.example/v1/',
    fetchImpl,
    timeoutMs: 200,
  });
  const result = await provider.generate({ wave: 5, time: 20, recent: ['x'] });
  assert.equal(result.id, 'ai-frenzy');
  assert.equal(captured.url, 'https://cloud.example/v1/chat/completions');
  assert.equal(captured.options.headers.Authorization, 'Bearer cloud-secret');
  const body = JSON.parse(captured.options.body);
  assert.equal(body.model, 'test-model');
  assert.equal(body.messages[0].role, 'system');
  assert.ok(body.messages[1].content.includes('волна 5'));
  assert.deepEqual(body.response_format, { type: 'json_object' });

  const httpFail = new CloudProvider({
    apiKey: 'k',
    fetchImpl: async () => ({ ok: false, status: 500, json: async () => ({}) }),
    timeoutMs: 200,
  });
  await assert.rejects(() => httpFail.generate({}), /Cloud AI HTTP 500/);
  const notConfigured = new CloudProvider({ apiKey: '', fetchImpl });
  assert.equal(notConfigured.isConfigured(), false);
});

test('ChaosAiService: валидный ответ провайдера нормализуется и не исполняет лишнее', async () => {
  const provider = {
    name: 'gemini',
    isConfigured: () => true,
    generate: async () => ({
      ...VALID_AI_EVENT,
      duration: 100,
      warning: 0,
      color: 'not-a-color',
      evil: 'drop me',
      modifiers: { ...VALID_AI_EVENT.modifiers, xpMul: 999, strikeInterval: 99, strikeCount: 2 },
    }),
  };
  const service = new ChaosAiService({ provider, timeoutMs: 200 });
  const event = await service.generateEvent({ wave: 4, time: 30, recent: [] });
  assert.equal(service.lastSource, 'gemini');
  assert.equal(event.source, 'gemini');
  assert.equal(event.evil, undefined);
  assert.equal(event.duration, CHAOS_LIMITS.duration[1]);
  assert.equal(event.warning, CHAOS_LIMITS.warning[0]);
  assert.equal(event.color, '192, 132, 252');
  assert.equal(event.modifiers.xpMul, CHAOS_LIMITS.xpMul[1]);
  assert.equal(event.modifiers.strikeInterval, CHAOS_LIMITS.strikeInterval[1]);
  // У события с интервалом ударов радиус не меньше 40.
  assert.ok(event.modifiers.strikeRadius >= 40);
});

test('ChaosAiService: fallback на локальное событие при ошибке/невалидном/повторе/таймауте', async () => {
  const context = { wave: 6, time: 40, recent: [] };

  const throwing = new ChaosAiService({
    provider: { name: 'cloud', generate: async () => { throw new Error('network'); } },
    timeoutMs: 100,
  });
  const ev1 = await throwing.generateEvent(context);
  assert.equal(ev1.source, 'local');
  assert.equal(throwing.lastSource, 'local');
  assert.equal(throwing.failures, 1);
  assert.ok(validateChaosEvent(ev1));

  const invalid = new ChaosAiService({
    provider: { name: 'gemini', generate: async () => ({ id: 'x', name: 'only' }) },
    timeoutMs: 100,
  });
  const ev2 = await invalid.generateEvent(context);
  assert.equal(ev2.source, 'local');
  assert.equal(invalid.lastSource, 'local');
  assert.ok(validateChaosEvent(ev2));

  const repeated = new ChaosAiService({
    provider: { name: 'gemini', generate: async () => VALID_AI_EVENT },
    timeoutMs: 100,
  });
  const ev3 = await repeated.generateEvent({ ...context, recent: ['ai-frenzy'] });
  assert.equal(ev3.source, 'local');
  assert.notEqual(ev3.id, 'ai-frenzy');
  assert.equal(repeated.failures, 1);

  const hanging = new ChaosAiService({
    provider: { name: 'cloud', generate: () => new Promise(() => {}) },
    timeoutMs: 25,
  });
  const ev4 = await hanging.generateEvent(context);
  assert.equal(ev4.source, 'local');
  assert.equal(hanging.lastSource, 'local');
  assert.ok(validateChaosEvent(ev4));
});

test('ChaosAiService: с env-ключом ходит через провайдер, при сбое — локально', async () => {
  let calls = 0;
  const okService = new ChaosAiService({
    env: { GEMINI_API_KEY: 'test-key' },
    fetchImpl: async () => {
      calls++;
      return geminiResponse(VALID_AI_EVENT);
    },
    timeoutMs: 200,
  });
  const ev = await okService.generateEvent({ wave: 2, time: 5, recent: [] });
  assert.equal(calls, 1);
  assert.equal(ev.source, 'gemini');
  assert.equal(okService.lastSource, 'gemini');
  assert.ok(validateChaosEvent(ev));

  const failService = new ChaosAiService({
    env: { GEMINI_API_KEY: 'test-key' },
    fetchImpl: async () => {
      throw new Error('offline');
    },
    timeoutMs: 200,
  });
  const fallback = await failService.generateEvent({ wave: 2, time: 5, recent: [] });
  assert.equal(fallback.source, 'local');
  assert.ok(validateChaosEvent(fallback));
});
