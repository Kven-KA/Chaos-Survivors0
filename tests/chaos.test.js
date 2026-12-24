// Тесты Chaos Mode: схема/валидация событий, лимиты параметров,
// жизненный цикл событий (предвестник → активность → завершение/очистка),
// метеоритные удары, AI-провайдер с fallback и отдельные рекорды Chaos.

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  validateChaosEvent,
  normalizeChaosEvent,
  LOCAL_CHAOS_EVENTS,
  CHAOS_LIMITS,
  CHAOS_MODIFIER_KEYS,
  CHAOS_STRIKE_KEYS,
  DEFAULT_CHAOS_MODIFIERS,
  ChaosManager,
} from '../public/js/game/chaos.js';
import { CHAOS_AI, GAME } from '../public/js/game/config.js';
import { Player } from '../public/js/entities/player.js';
import { Game } from '../public/js/game/game.js';
import {
  CHAOS_RECORDS_KEY,
  CLASSIC_RECORDS_KEY,
  ENDLESS_RECORDS_KEY,
  loadChaosRecords,
  saveChaosRecords,
  updateChaosRecords,
} from '../public/js/game/records.js';
import { makeGame, makeAudio, makeFx } from './_helpers.js';

function makeStorage() {
  const data = new Map();
  return {
    data,
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => data.set(k, String(v)),
  };
}

function makeChaosGame(player) {
  const banners = [];
  const events = [];
  const fx = makeFx();
  const audio = makeAudio();
  const game = makeGame({
    player,
    effects: fx,
    audio,
    ui: {
      showBanner(...args) {
        banners.push(args);
      },
    },
    onChaosEvent(ev, phase) {
      events.push({ id: ev.id, phase });
    },
  });
  return { game, banners, events, fx, audio };
}

test('Chaos: локальные события валидны, уникальны и укладываются в лимиты', () => {
  assert.equal(LOCAL_CHAOS_EVENTS.length, 8);
  const ids = new Set();
  for (const raw of LOCAL_CHAOS_EVENTS) {
    assert.ok(!ids.has(raw.id), `дублирующийся id ${raw.id}`);
    ids.add(raw.id);
    const clean = validateChaosEvent(raw);
    assert.ok(clean, `событие ${raw.id} должно быть валидным`);
    assert.equal(clean.id, raw.id);
    assert.ok(clean.duration >= CHAOS_LIMITS.duration[0] && clean.duration <= CHAOS_LIMITS.duration[1]);
    assert.ok(clean.warning >= CHAOS_LIMITS.warning[0] && clean.warning <= CHAOS_LIMITS.warning[1]);
    for (const key of CHAOS_MODIFIER_KEYS) {
      const [min, max] = CHAOS_LIMITS[key];
      assert.ok(clean.modifiers[key] >= min && clean.modifiers[key] <= max, `${raw.id}.${key}`);
      assert.ok(Number.isFinite(clean.modifiers[key]));
    }
    const [intMin, intMax] = CHAOS_LIMITS.strikeInterval;
    assert.ok(clean.modifiers.strikeInterval >= intMin && clean.modifiers.strikeInterval <= intMax);
    if (clean.modifiers.strikeInterval > 0) {
      for (const key of ['strikeDamage', 'strikeRadius', 'strikeCount']) {
        const [min, max] = CHAOS_LIMITS[key];
        assert.ok(clean.modifiers[key] >= min && clean.modifiers[key] <= max, `${raw.id}.${key}`);
        assert.ok(Number.isFinite(clean.modifiers[key]));
      }
    }
    // Событие без интервала ударов не имеет урона/радиуса/количества ударов.
    if (clean.modifiers.strikeInterval <= 0) {
      assert.equal(clean.modifiers.strikeDamage, 0);
      assert.equal(clean.modifiers.strikeCount, 0);
      assert.equal(clean.modifiers.strikeRadius, 0);
    }
  }
  // Есть событие с ударами и события-модификаторы без ударов.
  assert.ok(LOCAL_CHAOS_EVENTS.some((e) => e.modifiers.strikeInterval > 0));
  assert.ok(LOCAL_CHAOS_EVENTS.some((e) => !e.modifiers.strikeInterval));
});

test('Chaos: validateChaosEvent отклоняет мусор и не пропускает произвольные поля/код', () => {
  assert.equal(validateChaosEvent(null), null);
  assert.equal(validateChaosEvent([]), null);
  assert.equal(validateChaosEvent('event'), null);
  assert.equal(validateChaosEvent({ name: 'Без id', description: 'x' }), null);
  assert.equal(validateChaosEvent({ id: 'no-desc', name: 'Имя' }), null);
  assert.equal(validateChaosEvent({ id: '!!!', name: 'Имя', description: 'Описание' }), null);

  const clean = validateChaosEvent({
    id: '  Evil Event!!  ',
    name: '<script>Шторм</script>\u0000',
    description: 'Описание <b>с тегами</b> и управляющими символами\u0007',
    icon: '🔥🔥🔥🔥🔥',
    color: '999, -1, abc',
    duration: 9999,
    warning: -5,
    source: 'evil',
    arbitraryCode: 'process.exit(1)',
    modifiers: {
      playerDamageMul: Infinity,
      playerSpeedMul: 999,
      playerAttackSpeedMul: -100,
      enemySpeedMul: 'abc',
      enemyDamageMul: 99,
      enemyHpMul: 0.01,
      spawnIntervalMul: 10,
      xpMul: NaN,
      strikeInterval: 0.01,
      strikeDamage: 500,
      strikeRadius: 5,
      strikeCount: 99,
      runThis: 'alert(1)',
    },
  });
  assert.ok(clean);
  // id очищен до slug, тексты без тегов и ограничены.
  assert.equal(clean.id, 'evilevent');
  assert.ok(!clean.name.includes('<') && !clean.name.includes('>'));
  assert.ok(!clean.description.includes('<') && !clean.description.includes('>'));
  assert.equal(clean.icon, '🔥🔥🔥🔥');
  assert.equal(clean.color, '192, 132, 252');
  assert.equal(clean.duration, CHAOS_LIMITS.duration[1]);
  assert.equal(clean.warning, CHAOS_LIMITS.warning[0]);
  // Белый список полей: никаких лишних ключей.
  assert.deepEqual(
    Object.keys(clean).sort(),
    ['color', 'description', 'duration', 'icon', 'id', 'modifiers', 'name', 'source', 'warning']
  );
  assert.deepEqual(
    Object.keys(clean.modifiers).sort(),
    [...CHAOS_MODIFIER_KEYS, ...CHAOS_STRIKE_KEYS].sort()
  );
  assert.equal('runThis' in clean.modifiers, false);
  assert.equal('arbitraryCode' in clean, false);
  // Числа приведены к пределам, NaN/мусор — к безопасным значениям по умолчанию.
  assert.equal(clean.modifiers.playerDamageMul, 1); // Infinity → fallback 1
  assert.equal(clean.modifiers.playerSpeedMul, CHAOS_LIMITS.playerSpeedMul[1]);
  assert.equal(clean.modifiers.playerAttackSpeedMul, CHAOS_LIMITS.playerAttackSpeedMul[0]);
  assert.equal(clean.modifiers.enemySpeedMul, 1); // строка → fallback
  assert.equal(clean.modifiers.enemyDamageMul, CHAOS_LIMITS.enemyDamageMul[1]);
  assert.equal(clean.modifiers.enemyHpMul, CHAOS_LIMITS.enemyHpMul[0]);
  assert.equal(clean.modifiers.spawnIntervalMul, CHAOS_LIMITS.spawnIntervalMul[1]);
  assert.equal(clean.modifiers.xpMul, 1);
  // Удары: интервал clamp 0..3 (0.01), урон clamp 0..30, радиус минимум 40, количество clamp 0..3.
  assert.ok(Math.abs(clean.modifiers.strikeInterval - 0.01) < 1e-9);
  assert.equal(clean.modifiers.strikeDamage, 30);
  assert.equal(clean.modifiers.strikeRadius, 40);
  assert.equal(clean.modifiers.strikeCount, 3);
  for (const key of [...CHAOS_MODIFIER_KEYS, ...CHAOS_STRIKE_KEYS]) {
    assert.ok(Number.isFinite(clean.modifiers[key]), key);
  }

  // Источник санитизируется как обычный текст (без тегов/управляющих символов).
  assert.equal(clean.source, 'evil');
  assert.ok(validateChaosEvent({ ...clean, source: '<script>x\u0000</script>' }).source.length <= 16);
  const normalized = normalizeChaosEvent(
    { ...LOCAL_CHAOS_EVENTS[0], source: 'evil' },
    'ai'
  );
  assert.equal(normalized.source, 'ai');
  assert.equal(validateChaosEvent({ ...LOCAL_CHAOS_EVENTS[0] }).source, 'local');
  assert.equal(normalizeChaosEvent(null), null);
});

test('Chaos: validateChaosEvent по умолчанию оставляет нейтральные модификаторы', () => {
  const clean = validateChaosEvent({
    id: 'neutral',
    name: 'Нейтрально',
    description: 'Просто тест',
    modifiers: { xpMul: 1.25 },
  });
  assert.ok(clean);
  for (const key of CHAOS_MODIFIER_KEYS) {
    if (key === 'xpMul') assert.equal(clean.modifiers[key], 1.25);
    else assert.equal(clean.modifiers[key], DEFAULT_CHAOS_MODIFIERS[key]);
  }
  for (const key of CHAOS_STRIKE_KEYS) assert.equal(clean.modifiers[key], 0);
});

test('ChaosManager: предвестник → активность → завершение, телеграфы и очистка', () => {
  const player = new Player('archer', 500, 500);
  const { game, banners, events, audio } = makeChaosGame(player);
  let rngCalls = 0;
  const mgr = new ChaosManager({ rng: () => (rngCalls++, 0) });
  assert.equal(mgr.phase, 'idle');
  assert.equal(mgr.timeUntilNext, GAME.chaosFirstEventDelay);
  assert.equal(mgr.timeLeft, 0);

  // До истечения задержки событие не начинается.
  mgr.update(GAME.chaosFirstEventDelay - 0.5, game);
  assert.equal(mgr.phase, 'idle');

  // Начинается предвестник (warning) — урон/модификаторы ещё не активны.
  mgr.update(0.6, game);
  assert.equal(mgr.phase, 'warning');
  assert.equal(mgr.current.id, 'blood-moon');
  assert.ok(mgr.phaseTimer > 0);
  assert.equal(mgr.modifiers(), DEFAULT_CHAOS_MODIFIERS);
  assert.equal(mgr.activeModifier('enemySpeedMul', 1), 1);
  assert.ok(audio.played.includes('chaosWarn'));
  assert.ok(banners.length >= 1);
  assert.equal(banners.at(-1)[0], 'ПРЕДВЕСТНИК ХАОСА');
  assert.deepEqual(events.at(-1), { id: 'blood-moon', phase: 'warning' });

  // Через warning событие активируется.
  const warning = mgr.current.warning;
  mgr.update(warning - 0.01, game);
  assert.equal(mgr.phase, 'warning');
  mgr.update(0.02, game);
  assert.equal(mgr.phase, 'active');
  assert.equal(mgr.eventCount, 1);
  assert.deepEqual(mgr.recent, ['blood-moon']);
  assert.equal(mgr.modifiers().enemySpeedMul, 1.12);
  assert.equal(mgr.activeModifier('enemySpeedMul'), 1.12);
  assert.equal(mgr.activeModifier('xpMul'), 1.25);
  assert.equal(mgr.activeModifier('doesNotExist', 7), 7);
  assert.ok(audio.played.includes('chaosEvent'));
  assert.equal(banners.at(-1)[0], '☾ КРОВАВАЯ ЛУНА');
  assert.deepEqual(events.at(-1), { id: 'blood-moon', phase: 'active' });
  assert.ok(mgr.timeLeft > 0);

  // По истечении длительности событие завершается и эффекты снимаются.
  mgr.update(mgr.current.duration + 0.1, game);
  assert.equal(mgr.phase, 'idle');
  assert.equal(mgr.current, null);
  assert.equal(mgr.phaseTimer, 0);
  assert.equal(mgr.timeLeft, 0);
  assert.deepEqual(mgr.strikes, []);
  assert.equal(mgr.modifiers(), DEFAULT_CHAOS_MODIFIERS);
  assert.equal(mgr.activeModifier('enemySpeedMul'), 1);
  assert.ok(audio.played.includes('chaosEnd'));
  assert.deepEqual(events.at(-1), { id: 'blood-moon', phase: 'end' });
  assert.ok(mgr.timeUntilNext >= GAME.chaosEventMinGap);

  // Недавнее событие не выбирается повторно, пока есть альтернативы.
  assert.notEqual(mgr.pickLocalEvent().id, 'blood-moon');

  // Интеграция Game: модификаторы Chaos работают только в mode=chaos.
  const stub = {
    mode: 'chaos',
    chaos: { activeModifier: (key, fallback) => (key === 'playerDamageMul' ? 1.35 : fallback) },
  };
  assert.equal(Game.prototype.damageMultiplier.call(stub), 1.35);
  assert.equal(Game.prototype.enemySpeedMultiplier.call(stub), 1);
  assert.equal(Game.prototype.damageMultiplier.call({ mode: 'classic', chaos: stub.chaos }), 1);
});

test('ChaosManager: stop() завершает активное событие и сбрасывает состояние', () => {
  const player = new Player('archer', 500, 500);
  const { game, events } = makeChaosGame(player);
  const mgr = new ChaosManager({ rng: () => 0 });
  mgr.beginWarning(game);
  mgr.activate(game);
  mgr.strikes.push({ x: 1, y: 1, radius: 50, damage: 10, timer: 1, warn: 1 });
  assert.equal(mgr.phase, 'active');

  mgr.stop(game);
  assert.equal(mgr.phase, 'idle');
  assert.equal(mgr.current, null);
  assert.equal(mgr.eventCount, 0);
  assert.deepEqual(mgr.strikes, []);
  assert.deepEqual(mgr.recent, []);
  assert.equal(events.at(-1).phase, 'end');
  assert.equal(events.at(-1).id, 'blood-moon');
});

test('ChaosManager: удары Хаоса имеют телеграф, наносят ограниченный урон игроку и врагам', () => {
  const player = new Player('archer', 500, 500);
  const { game, fx } = makeChaosGame(player);
  game.getPlayers = () => [player];
  const enemy = {
    x: 0,
    y: 0,
    radius: 20,
    dead: false,
    hp: 100,
    takeDamage(amount) {
      this.hp -= amount;
      return amount;
    },
  };
  game.enemies = [enemy];

  const mgr = new ChaosManager({ rng: () => 0 });
  const meteor = normalizeChaosEvent(LOCAL_CHAOS_EVENTS.find((e) => e.id === 'meteor-rain'), 'local');
  mgr.current = meteor;
  mgr.phase = 'active';
  mgr.phaseTimer = 10;
  mgr.strikeTimer = 0;
  mgr.strikes = [];

  mgr.updateStrikes(0.01, game);
  assert.equal(mgr.strikes.length, meteor.modifiers.strikeCount);
  assert.equal(fx.calls.telegraphs.length, meteor.modifiers.strikeCount);
  for (const tel of fx.calls.telegraphs) {
    assert.equal(tel.shape, 'circle');
    assert.equal(tel.radius, meteor.modifiers.strikeRadius);
    assert.ok(tel.life > 0 && Number.isFinite(tel.life));
    // Телеграф не выходит за пределы арены.
    assert.ok(tel.x >= 98 && tel.x <= 1702);
    assert.ok(tel.y >= 98 && tel.y <= 1252);
  }
  assert.equal(player.hp, 120, 'во время предвестника удара урона нет');

  // Ставим игрока и врага точно в центр первого удара.
  const first = mgr.strikes[0];
  player.x = first.x;
  player.y = first.y;
  player.iframes = 0;
  enemy.x = first.x;
  enemy.y = first.y;
  // Второй удар уводим далеко, чтобы проверить урон ровно от одного.
  if (mgr.strikes[1]) {
    mgr.strikes[1].x = 1600;
    mgr.strikes[1].y = 1200;
  }

  const hpBefore = player.hp;
  mgr.updateStrikes(first.warn + 0.05, game);
  assert.equal(mgr.strikes.length, 0, 'все удары детонировали и удалены');
  assert.equal(player.hp, hpBefore - meteor.modifiers.strikeDamage);
  assert.equal(enemy.hp, 100 - 18);
  assert.ok(fx.calls.rings.length > 0);
  assert.ok(fx.calls.bursts.length > 0);
  assert.ok(fx.calls.shakes.length > 0);
  assert.ok(game.audio.played.includes('zoneBoom'));

  // Урон удара ограничен сверху даже при повреждённом событии.
  const badStrike = { x: player.x, y: player.y, radius: 78, damage: 9999, timer: 0, warn: 1 };
  player.iframes = 0;
  const hp2 = player.hp;
  mgr.detonateStrike(badStrike, game);
  assert.ok(player.hp >= hp2 - 30, 'урон удара ограничен 30');
  assert.ok(Number.isFinite(player.hp));

  // Завершение события очищает незавершённые удары.
  mgr.strikes.push({ x: 500, y: 500, radius: 78, damage: 12, timer: 1, warn: 1 });
  mgr.endEvent(game);
  assert.deepEqual(mgr.strikes, []);
  assert.equal(mgr.phase, 'idle');
});

test('ChaosManager: AI-провайдер предзагружает событие, невалидный ответ → локальный fallback', async () => {
  const player = new Player('archer', 500, 500);
  const { game } = makeChaosGame(player);

  const aiEvent = {
    id: 'ai-storm',
    name: 'Шторм ИИ',
    description: 'Событие от провайдера',
    duration: 20,
    warning: 2,
    color: '10, 20, 30',
    modifiers: { playerDamageMul: 1.3, enemySpeedMul: 1.1 },
  };
  const mgr = new ChaosManager({ rng: () => 0 });
  mgr.setProvider(async () => aiEvent);
  await Promise.resolve();
  await Promise.resolve();
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(mgr.prefetched?.id, 'ai-storm');
  assert.equal(mgr.prefetched?.source, 'ai');
  assert.equal(mgr.prefetched?.modifiers.playerDamageMul, 1.3);

  mgr.beginWarning(game);
  assert.equal(mgr.current.id, 'ai-storm');
  assert.equal(mgr.current.source, 'ai');
  assert.equal(mgr.prefetched, null);

  // Провайдер с ошибкой — предзагрузка остаётся пустой, выбирается локальное событие.
  const mgr2 = new ChaosManager({ rng: () => 0 });
  mgr2.setProvider(async () => {
    throw new Error('boom');
  });
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(mgr2.prefetched, null);
  mgr2.beginWarning(game);
  assert.equal(mgr2.current.id, 'blood-moon');
  assert.equal(mgr2.current.source, 'local');

  // Провайдер вернул невалидный объект — тоже fallback.
  const mgr3 = new ChaosManager({ rng: () => 0 });
  mgr3.setProvider(async () => ({ id: 'x' }));
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(mgr3.prefetched, null);

  // Провайдер повторил недавнее событие — оно не принимается.
  const mgr4 = new ChaosManager({ rng: () => 0 });
  mgr4.recent = ['ai-storm'];
  mgr4.setProvider(async () => aiEvent);
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(mgr4.prefetched, null);
});

test('Chaos: отдельные рекорды и учёт пережитых событий', () => {
  assert.notEqual(CHAOS_RECORDS_KEY, CLASSIC_RECORDS_KEY);
  assert.notEqual(CHAOS_RECORDS_KEY, ENDLESS_RECORDS_KEY);

  const storage = makeStorage();
  assert.deepEqual(loadChaosRecords(storage), { eventsSurvived: 0, bestWave: 0 });
  saveChaosRecords({ eventsSurvived: 4, bestWave: 9 }, storage);
  assert.deepEqual(loadChaosRecords(storage), { eventsSurvived: 4, bestWave: 9 });

  const updated = updateChaosRecords(loadChaosRecords(storage), { eventsSurvived: 3, wave: 12 });
  assert.deepEqual(updated, { eventsSurvived: 4, bestWave: 12 });
  const lower = updateChaosRecords(updated, { eventsSurvived: 1, wave: 2 });
  assert.deepEqual(lower, { eventsSurvived: 4, bestWave: 12 });
  assert.deepEqual(updateChaosRecords(null, { eventsSurvived: NaN, wave: Infinity }), {
    eventsSurvived: 0,
    bestWave: 0,
  });

  // Битые данные не ломают загрузку.
  storage.setItem(CHAOS_RECORDS_KEY, '{broken');
  assert.deepEqual(loadChaosRecords(storage), { eventsSurvived: 0, bestWave: 0 });
  storage.setItem(CHAOS_RECORDS_KEY, JSON.stringify({ eventsSurvived: Infinity, bestWave: -3 }));
  assert.deepEqual(loadChaosRecords(storage), { eventsSurvived: 0, bestWave: 0 });
  void CHAOS_AI;
});

test('Game.onChaosEvent: рекорды Chaos обновляются только по завершении события', () => {
  let rendered = 0;
  const state = {
    chaosEventsSurvived: 0,
    wave: 7,
    chaosRecords: { eventsSurvived: 0, bestWave: 0 },
    ui: {
      updateMenuRecords() {
        rendered++;
      },
    },
  };
  Game.prototype.onChaosEvent.call(state, { id: 'x' }, 'warning');
  assert.equal(state.chaosEventsSurvived, 0);
  assert.equal(rendered, 0);

  Game.prototype.onChaosEvent.call(state, { id: 'x' }, 'active');
  assert.equal(state.chaosEventsSurvived, 0);

  Game.prototype.onChaosEvent.call(state, { id: 'x' }, 'end');
  assert.equal(state.chaosEventsSurvived, 1);
  assert.deepEqual(state.chaosRecords, { eventsSurvived: 1, bestWave: 7 });
  assert.equal(rendered, 1);
});
