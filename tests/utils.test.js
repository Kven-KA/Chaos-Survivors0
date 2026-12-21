// Тесты математических утилит (чистый модуль без DOM).

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  TAU,
  PI,
  clamp,
  lerp,
  damp,
  rand,
  randInt,
  pick,
  shuffle,
  dist,
  dist2,
  normAngle,
  angleDiff,
  easeOutCubic,
  easeOutQuad,
  easeInQuad,
  smoothstep,
  formatTime,
  formatNumber,
  makeRng,
  pointInArc,
} from '../public/js/core/utils.js';

test('clamp, lerp, damp', () => {
  assert.equal(clamp(5, 0, 10), 5);
  assert.equal(clamp(-5, 0, 10), 0);
  assert.equal(clamp(50, 0, 10), 10);
  assert.equal(lerp(10, 20, 0.25), 12.5);
  assert.equal(lerp(10, 20, 0), 10);
  assert.equal(lerp(10, 20, 1), 20);
  // damp стремится к цели и не зависит от масштаба шага.
  let v = 0;
  for (let i = 0; i < 600; i++) v = damp(v, 100, 7, 1 / 60);
  assert.ok(Math.abs(v - 100) < 0.01, `damp: ${v}`);
  assert.ok(damp(0, 100, 10, 0.5) > damp(0, 100, 10, 0.1));
});

test('rand и randInt в заданных диапазонах', () => {
  for (let i = 0; i < 200; i++) {
    const a = rand(5, 7);
    assert.ok(a >= 5 && a < 7);
    const b = rand(3);
    assert.ok(b >= 0 && b < 3);
    const n = randInt(1, 4);
    assert.ok(Number.isInteger(n) && n >= 1 && n <= 4);
  }
});

test('pick и shuffle используют переданный ГПСЧ', () => {
  assert.equal(pick(['a', 'b', 'c'], () => 0), 'a');
  assert.equal(pick(['a', 'b', 'c'], () => 0.99), 'c');

  const src = [1, 2, 3, 4, 5, 6];
  const r1 = shuffle(src, makeRng(42));
  const r2 = shuffle(src, makeRng(42));
  assert.deepEqual(r1, r2, 'одинаковый seed → одинаковая перестановка');
  assert.deepEqual(src, [1, 2, 3, 4, 5, 6], 'исходный массив не мутируется');
  assert.deepEqual([...r1].sort((a, b) => a - b), src, 'это перестановка тех же элементов');
  const r3 = shuffle(src, makeRng(43));
  assert.notDeepEqual(r1, r3);

  // Крайние значения ГПСЧ не ломают перемешивание.
  assert.deepEqual(shuffle([1, 2, 3, 4], () => 0).sort(), [1, 2, 3, 4]);
  assert.deepEqual(shuffle([1, 2, 3, 4], () => 0.999999).sort(), [1, 2, 3, 4]);
});

test('dist и dist2', () => {
  assert.equal(dist(0, 0, 3, 4), 5);
  assert.equal(dist2(0, 0, 3, 4), 25);
  assert.equal(dist2(-2, 5, 1, 1), 25);
});

test('normAngle приводит угол в (-PI, PI]', () => {
  assert.ok(Math.abs(normAngle(0)) < 1e-12);
  assert.ok(Math.abs(normAngle(TAU)) < 1e-12);
  assert.ok(Math.abs(normAngle(3 * PI / 2) + PI / 2) < 1e-12);
  assert.ok(Math.abs(normAngle(-3 * PI / 2) - PI / 2) < 1e-12);
  // Диапазон реализации: [-π, π).
  assert.ok(Math.abs(normAngle(PI) + PI) < 1e-12);
  for (const a of [-20, -7, -3.5, 0.1, 4, 9, 123.456]) {
    const n = normAngle(a);
    assert.ok(n >= -PI - 1e-12 && n < PI + 1e-12, `${a} → ${n}`);
    // Разница с исходным углом кратна 2π.
    const k = (a - n) / TAU;
    assert.ok(Math.abs(k - Math.round(k)) < 1e-9);
  }
});

test('angleDiff — кратчайшая разность углов', () => {
  assert.ok(Math.abs(angleDiff(0.2, 3.2) + 3) < 1e-12);
  assert.ok(Math.abs(angleDiff(0.2, 0.2)) < 1e-12);
  assert.ok(Math.abs(angleDiff(0.1, 0.4) + 0.3) < 1e-12);
  // Через границу ±π: 179° и -179° отличаются на 2°, а не на 358°.
  const d = angleDiff((179 * PI) / 180, (-179 * PI) / 180);
  assert.ok(Math.abs(Math.abs(d) - (2 * PI) / 180) < 1e-9);
  for (const [a, b] of [[0, 3], [2, -2], [100, -100], [-7, 8]]) {
    assert.ok(Math.abs(angleDiff(a, b)) <= PI + 1e-12);
  }
});

test('функции плавности', () => {
  for (const f of [easeOutCubic, easeOutQuad, easeInQuad, smoothstep]) {
    assert.equal(f(0), 0);
    assert.equal(f(1), 1);
    assert.equal(f(-5), 0);
    assert.equal(f(5), 1);
    assert.ok(f(0.5) > 0 && f(0.5) < 1);
  }
  assert.equal(easeOutCubic(0.5), 0.875);
  assert.equal(easeOutQuad(0.5), 0.75);
  assert.equal(easeInQuad(0.5), 0.25);
  assert.equal(smoothstep(0.5), 0.5);
});

test('formatTime и formatNumber', () => {
  assert.equal(formatTime(0), '0:00');
  assert.equal(formatTime(5.9), '0:05');
  assert.equal(formatTime(65), '1:05');
  assert.equal(formatTime(600), '10:00');
  assert.equal(formatTime(-10), '0:00');
  assert.equal(formatNumber(0), '0');
  assert.equal(formatNumber(42.4), '42');
  const norm = (s) => s.replace(/[\s\u00A0\u202F]/g, ' ');
  assert.equal(norm(formatNumber(1234567)), '1 234 567');
});

test('makeRng(mulberry32) детерминирован и возвращает [0, 1)', () => {
  const a = makeRng(12345);
  const b = makeRng(12345);
  const c = makeRng(54321);
  const seqA = Array.from({ length: 10 }, a);
  const seqB = Array.from({ length: 10 }, b);
  const seqC = Array.from({ length: 10 }, c);
  assert.deepEqual(seqA, seqB);
  assert.notDeepEqual(seqA, seqC);
  for (const v of seqA) assert.ok(v >= 0 && v < 1);
});

test('pointInArc: попадание в сектор с учётом радиуса цели', () => {
  // Впереди, в пределах радиуса.
  assert.equal(pointInArc(100, 0, 0, 0, 0, PI / 2, 120), true);
  // Точно на границе радиуса.
  assert.equal(pointInArc(120, 0, 0, 0, 0, PI / 2, 120), true);
  // За радиусом — с учётом targetRadius.
  assert.equal(pointInArc(125, 0, 0, 0, 0, PI / 2, 120), false);
  assert.equal(pointInArc(125, 0, 0, 0, 0, PI / 2, 120, 10), true);
  // Сбоку под 90° при секторе 90° (±45°) — мимо.
  assert.equal(pointInArc(0, 100, 0, 0, 0, PI / 2, 120), false);
  // Под 44° — внутри.
  assert.equal(pointInArc(Math.cos(0.768) * 100, Math.sin(0.768) * 100, 0, 0, 0, PI / 2, 120), true);
  // Сзади — мимо.
  assert.equal(pointInArc(-100, 0, 0, 0, 0, PI / 2, 120), false);
  // В самом центре — попадание.
  assert.equal(pointInArc(0, 0, 0, 0, 1.23, PI / 2, 120), true);
  // Поворот сектора вместе с прицелом.
  assert.equal(pointInArc(0, 100, 0, 0, PI / 2, PI / 2, 120), true);
  assert.equal(pointInArc(100, 0, 0, 0, PI / 2, PI / 2, 120), false);
  // Большой радиус цели рядом с игроком расширяет угловой допуск.
  assert.equal(pointInArc(30, 50, 0, 0, 0, 0.2, 120, 0), false);
  assert.equal(pointInArc(30, 50, 0, 0, 0, 0.2, 120, 50), true);
});
