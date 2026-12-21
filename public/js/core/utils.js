// Общие математические утилиты. Модуль не зависит от DOM и браузера,
// поэтому его можно использовать в Node-тестах.

export const TAU = Math.PI * 2;
export const PI = Math.PI;

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const damp = (a, b, lambda, dt) => lerp(a, b, 1 - Math.exp(-lambda * dt));

export const rand = (a = 1, b) => {
  if (b === undefined) return Math.random() * a;
  return a + Math.random() * (b - a);
};
export const randInt = (a, b) => Math.floor(rand(a, b + 1));
export const pick = (arr, rng = Math.random) => arr[Math.floor(rng() * arr.length)];

export function shuffle(arr, rng = Math.random) {
  const copy = arr.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export const dist = (x1, y1, x2, y2) => Math.hypot(x2 - x1, y2 - y1);
export const dist2 = (x1, y1, x2, y2) => {
  const dx = x2 - x1;
  const dy = y2 - y1;
  return dx * dx + dy * dy;
};

// Приводит угол к диапазону (-PI, PI].
export function normAngle(a) {
  a = (a + Math.PI) % TAU;
  if (a < 0) a += TAU;
  return a - Math.PI;
}

export const angleDiff = (a, b) => normAngle(a - b);

export const easeOutCubic = (t) => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
export const easeOutQuad = (t) => 1 - (1 - clamp(t, 0, 1)) * (1 - clamp(t, 0, 1));
export const easeInQuad = (t) => clamp(t, 0, 1) * clamp(t, 0, 1);
export const smoothstep = (t) => {
  t = clamp(t, 0, 1);
  return t * t * (3 - 2 * t);
};

export function formatTime(seconds) {
  const total = Math.max(0, Math.floor(seconds));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function formatNumber(n) {
  return Math.round(n).toLocaleString('ru-RU');
}

// Детерминированный ГПСЧ (mulberry32) — для стабильной отрисовки арены.
export function makeRng(seed) {
  let a = seed >>> 0;
  return function rng() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function pointInArc(px, py, ox, oy, angle, arc, radius, targetRadius = 0) {
  const dx = px - ox;
  const dy = py - oy;
  const d = Math.hypot(dx, dy);
  if (d > radius + targetRadius) return false;
  if (d < 1e-4) return true;
  const diff = Math.abs(angleDiff(Math.atan2(dy, dx), angle));
  // Учитываем радиус цели: чем ближе цель, тем шире эффективный угол.
  const pad = targetRadius > 0 ? Math.asin(clamp(targetRadius / Math.max(d, targetRadius), 0, 1)) : 0;
  return diff <= arc / 2 + pad;
}
