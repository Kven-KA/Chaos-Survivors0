// Процедурные Canvas-спрайты: герои, враги, боссы, снаряды.
// Все персонажи рисуются векторно, без внешних изображений.
// Локальная система координат: +X — направление взгляда/атаки.

import { TAU, clamp, lerp, easeOutCubic, easeOutQuad } from '../core/utils.js';

function glowCircle(ctx, x, y, r, rgb, alpha) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, `rgba(${rgb}, ${alpha})`);
  g.addColorStop(0.45, `rgba(${rgb}, ${alpha * 0.45})`);
  g.addColorStop(1, `rgba(${rgb}, 0)`);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fill();
}

// ============================================================================
//  ГЕРОИ
// ============================================================================

export function drawHero(ctx, s) {
  ctx.save();
  ctx.rotate(s.facing || 0);
  const time = s.time || 0;
  const bob = s.moving ? Math.sin(s.movePhase || 0) * 1.6 : Math.sin(time * 2.4) * 0.7;

  if (s.classId === 'archer') drawArcher(ctx, s, time, bob);
  else if (s.classId === 'swordsman') drawSwordsman(ctx, s, time, bob);
  else if (s.classId === 'mage') drawMage(ctx, s, time, bob);
  else if (s.classId === 'guardian') drawGuardian(ctx, s, time, bob);
  else if (s.classId === 'assassin') drawAssassin(ctx, s, time, bob);
  else if (s.classId === 'support') drawSupport(ctx, s, time, bob);
  else drawSwordsman(ctx, s, time, bob);

  // Вспышка урона
  if (s.hurtFlash > 0) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    glowCircle(ctx, 0, 0, 42, '255, 70, 60', Math.min(0.75, s.hurtFlash * 1.8));
    ctx.restore();
  }
  ctx.restore();
}

function drawArcher(ctx, s, time, bob) {
  ctx.save();
  ctx.translate(0, bob);

  const ready = s.attackTimer <= 0.02;

  // Плащ-листва, развевающийся сзади
  const sway = Math.sin(time * 5 + (s.moving ? (s.movePhase || 0) : 0)) * 3;
  const cape = ctx.createLinearGradient(-40, 0, 0, 0);
  cape.addColorStop(0, 'rgba(13, 78, 70, 0.1)');
  cape.addColorStop(0.4, '#0f5c52');
  cape.addColorStop(1, '#14766a');
  ctx.fillStyle = cape;
  ctx.strokeStyle = '#072a26';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-2, -13);
  ctx.quadraticCurveTo(-22, -24 + sway, -40, -12 + sway * 1.4);
  ctx.quadraticCurveTo(-32, -4 + sway, -44, 4 + sway);
  ctx.quadraticCurveTo(-30, 8 + sway, -36, 20 + sway * 1.2);
  ctx.quadraticCurveTo(-18, 20, -2, 13);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Колчан за спиной
  ctx.save();
  ctx.rotate(-0.65);
  ctx.translate(-12, -17);
  ctx.fillStyle = '#3b2a1c';
  ctx.strokeStyle = '#160f0a';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(-6, -20, 12, 34, 4);
  ctx.fill();
  ctx.stroke();
  // Оперения стрел
  for (let i = -1; i <= 1; i++) {
    ctx.strokeStyle = '#e7d7a8';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(i * 2.6, -20);
    ctx.lineTo(i * 2.6, -31 - Math.abs(i) * 2);
    ctx.stroke();
    ctx.fillStyle = i === 0 ? '#5eead4' : '#f0b45a';
    ctx.beginPath();
    ctx.moveTo(i * 2.6, -31 - Math.abs(i) * 2);
    ctx.lineTo(i * 2.6 - 4, -26);
    ctx.lineTo(i * 2.6 + 4, -26);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // Тело (куртка следопыта)
  const body = ctx.createRadialGradient(-5, -6, 2, 0, 0, 21);
  body.addColorStop(0, '#2f9d8b');
  body.addColorStop(0.55, '#17685c');
  body.addColorStop(1, '#0a3833');
  ctx.fillStyle = body;
  ctx.strokeStyle = '#041f1c';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.ellipse(0, 0, 18, 16, 0, 0, TAU);
  ctx.fill();
  ctx.stroke();

  // Ремень через грудь
  ctx.strokeStyle = '#3b2a1c';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(-10, -11);
  ctx.lineTo(4, 11);
  ctx.stroke();
  ctx.strokeStyle = '#d9a441';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(-3, 0, 3.2, 0, TAU);
  ctx.stroke();

  // Наплечники-листья
  for (const side of [-1, 1]) {
    ctx.fillStyle = '#0d4f47';
    ctx.strokeStyle = '#041f1c';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.ellipse(-2, side * 13, 8, 5.5, side * 0.5, 0, TAU);
    ctx.fill();
    ctx.stroke();
  }

  // Капюшон
  const hood = ctx.createRadialGradient(3, -3, 1, 6, 0, 14);
  hood.addColorStop(0, '#1f8475');
  hood.addColorStop(1, '#08302b');
  ctx.fillStyle = hood;
  ctx.strokeStyle = '#041f1c';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(-4, -10);
  ctx.quadraticCurveTo(6, -15, 16, -7);
  ctx.quadraticCurveTo(21, 0, 16, 7);
  ctx.quadraticCurveTo(6, 15, -4, 10);
  ctx.quadraticCurveTo(0, 0, -4, -10);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Лицо в тени капюшона и светящиеся глаза
  ctx.fillStyle = '#041614';
  ctx.beginPath();
  ctx.ellipse(11, 0, 5.5, 6.2, 0, 0, TAU);
  ctx.fill();
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = '#7ffce8';
  ctx.beginPath();
  ctx.arc(12.5, -2.6, 1.5, 0, TAU);
  ctx.arc(12.5, 2.6, 1.5, 0, TAU);
  ctx.fill();
  ctx.restore();

  // Лук
  ctx.save();
  ctx.translate(12, 2);
  ctx.lineCap = 'round';
  // Внутреннее свечение лука
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = ready ? 'rgba(94, 234, 212, 0.38)' : 'rgba(94, 234, 212, 0.16)';
  ctx.lineWidth = 11;
  ctx.beginPath();
  ctx.arc(0, 0, 27, -1.18, 1.18);
  ctx.stroke();
  ctx.restore();
  // Дерево лука
  ctx.strokeStyle = '#8a5a2b';
  ctx.lineWidth = 5.5;
  ctx.beginPath();
  ctx.arc(0, 0, 27, -1.18, 1.18);
  ctx.stroke();
  ctx.strokeStyle = '#f6d28a';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.arc(0, 0, 27, -1.18, 1.18);
  ctx.stroke();

  // Тетива
  const tipX = Math.cos(1.18) * 27;
  const tipY = Math.sin(1.18) * 27;
  ctx.strokeStyle = 'rgba(230, 255, 250, 0.85)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(tipX, -tipY);
  ctx.lineTo(tipX - 7, 0);
  ctx.lineTo(tipX, tipY);
  ctx.stroke();

  // Стрела на тетиве
  ctx.strokeStyle = ready ? '#fef3c7' : '#b8a97f';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(tipX - 7, 0);
  ctx.lineTo(tipX + 27, 0);
  ctx.stroke();
  // Наконечник
  ctx.fillStyle = ready ? '#a7fff1' : '#7dd3c8';
  ctx.beginPath();
  ctx.moveTo(tipX + 34, 0);
  ctx.lineTo(tipX + 24, -4);
  ctx.lineTo(tipX + 24, 4);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  ctx.restore();
}

function drawSwordsman(ctx, s, time, bob) {
  ctx.save();
  ctx.translate(0, bob);

  // Анимация взмаха: 0..1, иначе -1
  const swinging = s.slashProgress >= 0;
  const arc = s.slashArc || 2.3;

  // Алый плащ
  const sway = Math.sin(time * 4.5 + (s.moving ? (s.movePhase || 0) : 0)) * 3;
  const cape = ctx.createLinearGradient(-44, 0, 0, 0);
  cape.addColorStop(0, 'rgba(127, 29, 29, 0.15)');
  cape.addColorStop(0.4, '#7f1d1d');
  cape.addColorStop(1, '#b91c1c');
  ctx.fillStyle = cape;
  ctx.strokeStyle = '#3f0a0a';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(-4, -15);
  ctx.quadraticCurveTo(-26, -26 + sway, -42, -18 + sway * 1.5);
  ctx.quadraticCurveTo(-32, -8 + sway, -46, 0 + sway);
  ctx.quadraticCurveTo(-32, 10 + sway, -40, 22 + sway * 1.3);
  ctx.quadraticCurveTo(-22, 22, -4, 15);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Наплечники
  for (const side of [-1, 1]) {
    const sg = ctx.createRadialGradient(-4, side * 17, 1, -2, side * 14, 11);
    sg.addColorStop(0, '#d7deea');
    sg.addColorStop(0.5, '#7d879b');
    sg.addColorStop(1, '#343b4a');
    ctx.fillStyle = sg;
    ctx.strokeStyle = '#161b25';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.ellipse(-2, side * 14, 10.5, 8, 0, 0, TAU);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#fbbf24';
    ctx.beginPath();
    ctx.arc(-2, side * 15, 2.2, 0, TAU);
    ctx.fill();
  }

  // Корпус в броне
  const body = ctx.createRadialGradient(-6, -7, 2, 0, 0, 24);
  body.addColorStop(0, '#dbe3ef');
  body.addColorStop(0.4, '#8a94a8');
  body.addColorStop(1, '#343b4b');
  ctx.fillStyle = body;
  ctx.strokeStyle = '#141923';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.ellipse(0, 0, 21, 18, 0, 0, TAU);
  ctx.fill();
  ctx.stroke();

  // Нагрудник и герб
  ctx.fillStyle = '#7f1d1d';
  ctx.beginPath();
  ctx.moveTo(2, -9);
  ctx.lineTo(14, -5);
  ctx.lineTo(16, 5);
  ctx.lineTo(2, 9);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#fbbf24';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.fillStyle = '#fde68a';
  ctx.beginPath();
  ctx.moveTo(8, -4);
  ctx.lineTo(11, 0);
  ctx.lineTo(8, 4);
  ctx.lineTo(5, 0);
  ctx.closePath();
  ctx.fill();

  // Шлем
  const helm = ctx.createRadialGradient(4, -4, 1, 7, 0, 14);
  helm.addColorStop(0, '#e5ebf5');
  helm.addColorStop(0.55, '#8d97ab');
  helm.addColorStop(1, '#3a4152');
  ctx.fillStyle = helm;
  ctx.strokeStyle = '#141923';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.ellipse(7, 0, 11.5, 10.5, 0, 0, TAU);
  ctx.fill();
  ctx.stroke();

  // Гребень шлема
  ctx.fillStyle = '#dc2626';
  ctx.strokeStyle = '#5c0b0b';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(-2, -3);
  ctx.quadraticCurveTo(-16, -8, -24, 0);
  ctx.quadraticCurveTo(-15, 6, -2, 3);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Смотровая щель
  ctx.fillStyle = '#0b0f17';
  ctx.beginPath();
  ctx.roundRect(11, -6.5, 5.5, 13, 2.5);
  ctx.fill();
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = '#fde68a';
  ctx.beginPath();
  ctx.arc(14.2, -3, 1.3, 0, TAU);
  ctx.arc(14.2, 3, 1.3, 0, TAU);
  ctx.fill();
  ctx.restore();

  // Щит в левой руке
  ctx.save();
  ctx.translate(5, 19);
  ctx.rotate(0.25);
  const sh = ctx.createLinearGradient(-10, -12, 10, 12);
  sh.addColorStop(0, '#c7d2e3');
  sh.addColorStop(0.5, '#6b768c');
  sh.addColorStop(1, '#2c3342');
  ctx.fillStyle = sh;
  ctx.strokeStyle = '#141923';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(0, -13);
  ctx.quadraticCurveTo(12, -12, 11, 2);
  ctx.quadraticCurveTo(9, 12, 0, 16);
  ctx.quadraticCurveTo(-9, 12, -11, 2);
  ctx.quadraticCurveTo(-12, -12, 0, -13);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = '#fbbf24';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, -8);
  ctx.lineTo(0, 10);
  ctx.moveTo(-6, 0);
  ctx.lineTo(6, 0);
  ctx.stroke();
  ctx.fillStyle = '#fbbf24';
  ctx.beginPath();
  ctx.arc(0, 0, 2.6, 0, TAU);
  ctx.fill();
  ctx.restore();

  // Меч в правой руке
  ctx.save();
  ctx.translate(9, -14);
  const rest = -0.38;
  let swing = rest;
  if (swinging) {
    const p = clamp(s.slashProgress, 0, 1);
    const e = easeOutCubic(p);
    swing = lerp(-arc * 0.5 + 0.1, arc * 0.5 - 0.1, e);
  }
  ctx.rotate(swing);

  // Рукоять и гарда
  ctx.strokeStyle = '#3b2a1c';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-9, 0);
  ctx.lineTo(4, 0);
  ctx.stroke();
  ctx.fillStyle = '#fbbf24';
  ctx.strokeStyle = '#78350f';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(3, -10, 6, 20, 2.5);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#fde68a';
  ctx.beginPath();
  ctx.arc(-10, 0, 3.4, 0, TAU);
  ctx.fill();

  // Клинок
  const blade = ctx.createLinearGradient(0, -5, 0, 5);
  blade.addColorStop(0, '#f8fafc');
  blade.addColorStop(0.5, '#cbd5e1');
  blade.addColorStop(1, '#64748b');
  if (swinging) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.shadowColor = 'rgba(255, 214, 120, 0.95)';
    ctx.shadowBlur = 16;
    ctx.fillStyle = 'rgba(255, 235, 180, 0.9)';
    ctx.beginPath();
    ctx.moveTo(9, -5.5);
    ctx.lineTo(68, -1.5);
    ctx.lineTo(76, 0);
    ctx.lineTo(68, 1.5);
    ctx.lineTo(9, 5.5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  ctx.fillStyle = blade;
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(9, -5.5);
  ctx.lineTo(66, -4);
  ctx.lineTo(77, 0);
  ctx.lineTo(66, 4);
  ctx.lineTo(9, 5.5);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // Дол клинка
  ctx.strokeStyle = 'rgba(71, 85, 105, 0.8)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(15, 0);
  ctx.lineTo(58, 0);
  ctx.stroke();
  ctx.restore();

  ctx.restore();
}

// ============================================================================
//  ОБЫЧНЫЕ ВРАГИ
// ============================================================================

// Наземный враг ближнего боя — «Гуль»
export function drawGhoul(ctx, e, time) {
  const scale = e.radius / 17;
  const seed = e.seed || 0;
  const t = time + seed;
  const wind = e.state === 'windup' ? clamp(1 - e.stateTimer / e.windupDuration, 0, 1) : 0;
  const lunge = e.state === 'lunge' ? 1 : 0;

  ctx.save();
  ctx.rotate(e.facing);
  ctx.scale(scale, scale);

  // Телеграф замаха — конус перед гулем
  if (e.state === 'windup') {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const a = 0.06 + wind * 0.3;
    const g = ctx.createRadialGradient(0, 0, 12, 0, 0, 62);
    g.addColorStop(0, `rgba(255, 90, 50, 0)`);
    g.addColorStop(0.6, `rgba(255, 90, 50, ${a * 0.7})`);
    g.addColorStop(1, `rgba(255, 130, 70, ${a})`);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, 62, -0.62, 0.62);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  const jitter = wind * Math.sin(t * 55) * 1.5 - wind * 3;
  ctx.translate(jitter + lunge * 6, 0);

  // Задние лапы/тень тела
  ctx.fillStyle = '#10160f';
  ctx.beginPath();
  ctx.ellipse(-10, -8, 7, 5, 0.4, 0, TAU);
  ctx.ellipse(-10, 8, 7, 5, -0.4, 0, TAU);
  ctx.fill();

  // Шипы на спине
  ctx.fillStyle = '#232d22';
  ctx.strokeStyle = '#070b06';
  ctx.lineWidth = 1.5;
  for (const [sx, sy, ang, len] of [
    [-12, -8, -2.3, 11],
    [-15, 0, Math.PI, 13],
    [-12, 8, 2.3, 11],
  ]) {
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(ang);
    ctx.beginPath();
    ctx.moveTo(0, -3.5);
    ctx.lineTo(len, 0);
    ctx.lineTo(0, 3.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // Туловище
  const body = ctx.createRadialGradient(-4, -4, 2, 0, 0, 20);
  body.addColorStop(0, wind > 0 ? '#6b4a3f' : '#4d5c46');
  body.addColorStop(0.55, '#2b3a2b');
  body.addColorStop(1, '#101710');
  ctx.fillStyle = body;
  ctx.strokeStyle = '#060a06';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.ellipse(-2, 0, 16, 14 + Math.sin(t * 3) * 0.8, 0, 0, TAU);
  ctx.fill();
  ctx.stroke();

  // Рёбра-полосы
  ctx.strokeStyle = 'rgba(10, 16, 10, 0.7)';
  ctx.lineWidth = 1.6;
  for (let i = -1; i <= 1; i++) {
    ctx.beginPath();
    ctx.arc(-4, 0, 8 + i * 3, -0.9, 0.9);
    ctx.stroke();
  }

  // Руки с когтями, тянутся вперёд
  const reach = 20 + wind * 9 + lunge * 9 + Math.sin(t * 6) * 1.5;
  ctx.strokeStyle = '#33432f';
  ctx.lineCap = 'round';
  for (const side of [-1, 1]) {
    ctx.lineWidth = 6.5;
    ctx.beginPath();
    ctx.moveTo(4, side * 10);
    ctx.quadraticCurveTo(13, side * 15, reach, side * (8 - wind * 4));
    ctx.stroke();
    // Когти
    ctx.strokeStyle = wind > 0.4 ? '#ffd7b0' : '#c9c2a6';
    ctx.lineWidth = 2;
    for (let c = -1; c <= 1; c++) {
      ctx.beginPath();
      ctx.moveTo(reach, side * (8 - wind * 4));
      ctx.lineTo(reach + 8, side * (8 - wind * 4) + c * 3.2);
      ctx.stroke();
    }
    ctx.strokeStyle = '#33432f';
  }

  // Голова
  ctx.fillStyle = '#39493a';
  ctx.strokeStyle = '#060a06';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(9, 0, 9, 8, 0, 0, TAU);
  ctx.fill();
  ctx.stroke();

  // Пасть
  ctx.fillStyle = '#0b0708';
  ctx.beginPath();
  ctx.ellipse(14, 0, 4.5, 5.5, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#e7dcc0';
  for (const ty of [-3, -1, 1, 3]) {
    ctx.beginPath();
    ctx.moveTo(13, ty - 0.9);
    ctx.lineTo(16.2, ty);
    ctx.lineTo(13, ty + 0.9);
    ctx.closePath();
    ctx.fill();
  }

  // Глаза
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  glowCircle(ctx, 11, -4, 6, '255, 90, 50', 0.35 + wind * 0.4);
  glowCircle(ctx, 11, 4, 6, '255, 90, 50', 0.35 + wind * 0.4);
  ctx.fillStyle = wind > 0.5 ? '#ffd166' : '#ff6b3d';
  ctx.beginPath();
  ctx.arc(11, -3.8, 2.2, 0, TAU);
  ctx.arc(11, 3.8, 2.2, 0, TAU);
  ctx.fill();
  ctx.restore();

  // Вспышка от удара игрока
  if (e.flash > 0) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    glowCircle(ctx, 0, 0, 26, '255, 240, 220', Math.min(0.9, e.flash * 4));
    ctx.restore();
  }
  // Оглушение
  if (e.stun > 0) {
    ctx.save();
    ctx.strokeStyle = 'rgba(253, 224, 71, 0.9)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 23, t * 6, t * 6 + 1.4);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, 23, t * 6 + Math.PI, t * 6 + Math.PI + 1.4);
    ctx.stroke();
    ctx.restore();
  }

  ctx.restore();
}

// Летающий враг дальнего боя — «Плакальщик»
export function drawWraith(ctx, e, time) {
  const seed = e.seed || 0;
  const t = time + seed;
  const wind = e.state === 'windup' ? clamp(1 - e.stateTimer / e.windupDuration, 0, 1) : 0;
  const flap = Math.sin(t * 11) * 0.6;

  ctx.save();
  ctx.rotate(e.facing);

  // Луч прицеливания во время замаха
  if (e.state === 'windup') {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = `rgba(244, 114, 182, ${0.12 + wind * 0.35})`;
    ctx.lineWidth = 2 + wind * 2;
    ctx.setLineDash([10, 12]);
    ctx.lineDashOffset = -time * 80;
    ctx.beginPath();
    ctx.moveTo(18, 0);
    ctx.lineTo(e.aimDistance || 340, 0);
    ctx.stroke();
    ctx.restore();
  }

  // Крылья
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.scale(1, side);
    ctx.rotate(flap * 0.35 * side * side);
    const wing = ctx.createLinearGradient(-6, 0, -4, 38);
    wing.addColorStop(0, '#6d28d9');
    wing.addColorStop(0.6, '#3b1578');
    wing.addColorStop(1, 'rgba(30, 10, 64, 0.75)');
    ctx.fillStyle = wing;
    ctx.strokeStyle = '#1e0b3a';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(-2, 3);
    ctx.quadraticCurveTo(6, 14, -2, 23);
    ctx.quadraticCurveTo(-8, 36, -16, 34);
    ctx.lineTo(-13, 27);
    ctx.quadraticCurveTo(-20, 30, -26, 24);
    ctx.lineTo(-18, 19);
    ctx.quadraticCurveTo(-15, 10, -8, 4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Прожилки крыла
    ctx.strokeStyle = 'rgba(196, 181, 253, 0.3)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(-2, 5);
    ctx.lineTo(-14, 22);
    ctx.moveTo(-8, 6);
    ctx.lineTo(-20, 21);
    ctx.stroke();
    ctx.restore();
  }

  // Рваный плащ-призрак
  const sway = Math.sin(t * 5) * 2.5;
  const body = ctx.createLinearGradient(12, 0, -22, 0);
  body.addColorStop(0, '#a855f7');
  body.addColorStop(0.45, '#6d28d9');
  body.addColorStop(1, '#2e1065');
  ctx.fillStyle = body;
  ctx.strokeStyle = '#1e0b3a';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(8, -9);
  ctx.quadraticCurveTo(-4, -14, -12, -10 + sway);
  ctx.lineTo(-19, -5 + sway);
  ctx.lineTo(-12, -2 + sway * 0.5);
  ctx.lineTo(-20, 3 + sway);
  ctx.lineTo(-11, 5 + sway * 0.6);
  ctx.lineTo(-16, 11 + sway);
  ctx.quadraticCurveTo(-2, 14, 8, 9);
  ctx.quadraticCurveTo(14, 4, 13, 0);
  ctx.quadraticCurveTo(14, -4, 8, -9);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Светящееся ядро
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  glowCircle(ctx, 0, 0, 15 + wind * 8, '236, 72, 153', 0.35 + wind * 0.35);
  ctx.fillStyle = '#fbcfe8';
  ctx.beginPath();
  ctx.arc(0, 0, 3.6 + Math.sin(t * 6) * 0.5, 0, TAU);
  ctx.fill();
  ctx.restore();

  // Маска-лицо
  ctx.fillStyle = '#e9d5ff';
  ctx.strokeStyle = '#2e1065';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.ellipse(9, 0, 6.5, 5.6, 0, 0, TAU);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#1e0b3a';
  ctx.beginPath();
  ctx.ellipse(10.5, -2.2, 1.8, 2.4, 0.2, 0, TAU);
  ctx.ellipse(10.5, 2.2, 1.8, 2.4, -0.2, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#f472b6';
  ctx.beginPath();
  ctx.arc(10.8, -2.2, 0.9, 0, TAU);
  ctx.arc(10.8, 2.2, 0.9, 0, TAU);
  ctx.fill();

  // Заряжающийся снаряд
  if (e.state === 'windup') {
    const rr = 3 + wind * 9;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    glowCircle(ctx, 17, 0, rr * 2.6, '244, 114, 182', 0.75);
    ctx.fillStyle = '#fff0f8';
    ctx.beginPath();
    ctx.arc(17, 0, rr * 0.55, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  if (e.flash > 0) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    glowCircle(ctx, 0, 0, 28, '255, 240, 255', Math.min(0.9, e.flash * 4));
    ctx.restore();
  }

  ctx.restore();
}

// ============================================================================
//  БОССЫ
// ============================================================================

// Мини-босс — «Мясник Бездны»
export function drawButcher(ctx, b, time) {
  const enraged = b.hp / b.maxHp < 0.4;
  const t = time + (b.seed || 0);
  const wind = b.telegraphing ? 1 : 0;
  const pulse = 0.5 + Math.sin(t * (enraged ? 8 : 4)) * 0.5;
  const breathe = Math.sin(t * 3) * 1.5;

  ctx.save();
  ctx.rotate(b.facing);

  // Аура
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const auraR = 84 + pulse * 10 + (enraged ? 14 : 0);
  glowCircle(ctx, 0, 0, auraR, enraged ? '255, 50, 40' : '220, 60, 40', 0.22 + pulse * 0.12);
  ctx.restore();

  ctx.translate(0, breathe * 0.4);

  // Шипастая спина / плащ
  ctx.fillStyle = '#26090d';
  ctx.strokeStyle = '#070203';
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.ellipse(-10, 0, 44, 40, 0, 0, TAU);
  ctx.fill();
  ctx.stroke();
  for (const [sy, ang, len] of [
    [-30, -2.5, 24],
    [-16, -2.9, 26],
    [0, Math.PI, 28],
    [16, 2.9, 26],
    [30, 2.5, 24],
  ]) {
    ctx.save();
    ctx.translate(-16, sy);
    ctx.rotate(ang);
    const sg = ctx.createLinearGradient(0, 0, len, 0);
    sg.addColorStop(0, '#4b1d24');
    sg.addColorStop(1, '#1a0709');
    ctx.fillStyle = sg;
    ctx.beginPath();
    ctx.moveTo(0, -9);
    ctx.lineTo(len, 0);
    ctx.lineTo(0, 9);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // Массивное тело
  const body = ctx.createRadialGradient(4, -14, 6, 0, 0, 50);
  body.addColorStop(0, enraged ? '#b93a32' : '#8a2c2c');
  body.addColorStop(0.5, '#5a1c20');
  body.addColorStop(1, '#230a0e');
  ctx.fillStyle = body;
  ctx.strokeStyle = '#080203';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.ellipse(0, 0, 42, 38, 0, 0, TAU);
  ctx.fill();
  ctx.stroke();

  // Броневые пластины на плечах
  for (const side of [-1, 1]) {
    const pg = ctx.createLinearGradient(0, side * 18, 0, side * 46);
    pg.addColorStop(0, '#6e6678');
    pg.addColorStop(0.5, '#3f3a4b');
    pg.addColorStop(1, '#1c1924');
    ctx.fillStyle = pg;
    ctx.strokeStyle = '#0c0a12';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(-4, side * 32, 21, 12, side * 0.25, 0, TAU);
    ctx.fill();
    ctx.stroke();
    // Заклёпки
    ctx.fillStyle = '#b8a9c9';
    for (let i = -1; i <= 1; i++) {
      ctx.beginPath();
      ctx.arc(-4 + i * 11, side * 33, 2, 0, TAU);
      ctx.fill();
    }
  }

  // Раскалённые трещины на груди
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = `rgba(255, 130, 50, ${0.55 + pulse * 0.4})`;
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-10, -12);
  ctx.lineTo(-1, -3);
  ctx.lineTo(-8, 6);
  ctx.lineTo(2, 14);
  ctx.moveTo(-1, -3);
  ctx.lineTo(9, -8);
  ctx.moveTo(2, 14);
  ctx.lineTo(11, 9);
  ctx.stroke();
  ctx.restore();

  // Голова с рогами
  ctx.save();
  ctx.translate(26, 0);
  // Рога
  ctx.fillStyle = '#d6c8b4';
  ctx.strokeStyle = '#2a1d16';
  ctx.lineWidth = 2.5;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(-2, side * 10);
    ctx.quadraticCurveTo(12, side * 26, 26, side * 27);
    ctx.quadraticCurveTo(15, side * 15, 8, side * 5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  // Шлем-череп
  const helm = ctx.createRadialGradient(2, -4, 2, 0, 0, 22);
  helm.addColorStop(0, '#6b5560');
  helm.addColorStop(0.6, '#38262e');
  helm.addColorStop(1, '#160b10');
  ctx.fillStyle = helm;
  ctx.strokeStyle = '#0a0407';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.ellipse(2, 0, 19, 17, 0, 0, TAU);
  ctx.fill();
  ctx.stroke();
  // Глаза
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  glowCircle(ctx, 11, -6, 10, '255, 110, 40', 0.55 + pulse * 0.35);
  glowCircle(ctx, 11, 6, 10, '255, 110, 40', 0.55 + pulse * 0.35);
  ctx.fillStyle = '#ffe3a3';
  ctx.beginPath();
  ctx.ellipse(12, -6, 3.2, 2.2, 0.2, 0, TAU);
  ctx.ellipse(12, 6, 3.2, 2.2, -0.2, 0, TAU);
  ctx.fill();
  ctx.restore();
  // Пасть с клыками
  ctx.fillStyle = '#120608';
  ctx.beginPath();
  ctx.ellipse(15, 0, 6, 8.5, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#f3e8cf';
  for (const [fy, len] of [
    [-5, 4],
    [-1.5, 5],
    [1.5, 5],
    [5, 4],
  ]) {
    ctx.beginPath();
    ctx.moveTo(13, fy - 1.4);
    ctx.lineTo(13 + len, fy);
    ctx.lineTo(13, fy + 1.4);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // Рука с гигантским тесаком
  ctx.save();
  ctx.translate(8, 34);
  const armSwing = b.armSwing || 0;
  ctx.rotate(-0.55 - armSwing);
  // Плечо-предплечье
  ctx.strokeStyle = '#5a1c20';
  ctx.lineWidth = 15;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(22, 4);
  ctx.stroke();
  ctx.strokeStyle = '#230a0e';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(0, 7);
  ctx.lineTo(22, 11);
  ctx.stroke();
  // Тесак
  ctx.translate(22, 4);
  const bladeG = ctx.createLinearGradient(0, -10, 50, 10);
  bladeG.addColorStop(0, '#d8dde8');
  bladeG.addColorStop(0.5, '#8a92a5');
  bladeG.addColorStop(1, '#4a4f60');
  ctx.fillStyle = bladeG;
  ctx.strokeStyle = '#13151d';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(-2, -9);
  ctx.lineTo(46, -16);
  ctx.quadraticCurveTo(62, -8, 56, 10);
  ctx.lineTo(40, 14);
  ctx.lineTo(-2, 9);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // Кровь на лезвии
  ctx.fillStyle = 'rgba(160, 20, 30, 0.85)';
  ctx.beginPath();
  ctx.moveTo(34, 10);
  ctx.quadraticCurveTo(50, 8, 54, 2);
  ctx.quadraticCurveTo(48, 18, 38, 30);
  ctx.quadraticCurveTo(40, 18, 34, 10);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Вторая рука (кулак)
  ctx.fillStyle = '#6b2226';
  ctx.strokeStyle = '#1c080b';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.ellipse(10, -35, 13, 11, -0.3, 0, TAU);
  ctx.fill();
  ctx.stroke();

  // Вспышка урона
  if (b.flash > 0) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    glowCircle(ctx, 0, 0, 62, '255, 235, 220', Math.min(0.75, b.flash * 3));
    ctx.restore();
  }
  // Оглушение
  if (b.stun > 0) {
    ctx.save();
    ctx.strokeStyle = 'rgba(253, 224, 71, 0.9)';
    ctx.lineWidth = 4;
    ctx.setLineDash([10, 8]);
    ctx.beginPath();
    ctx.arc(0, 0, 58, t * 4, t * 4 + TAU * 0.5);
    ctx.stroke();
    ctx.restore();
  }
  if (wind) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    glowCircle(ctx, 0, 0, 70, '255, 90, 40', 0.18);
    ctx.restore();
  }

  ctx.restore();
}

// Финальный босс — «Владыка Хаоса»
export function drawChaosLord(ctx, b, time) {
  const phase2 = b.phase >= 2;
  const t = time + (b.seed || 0);
  const pulse = 0.5 + Math.sin(t * (phase2 ? 6.5 : 3.6)) * 0.5;
  const hover = Math.sin(t * 2.2) * 3;
  const cast = b.telegraphing ? 1 : 0;

  ctx.save();
  ctx.rotate(b.facing);
  ctx.translate(0, hover);

  // Аура
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  glowCircle(ctx, 0, 0, 105 + pulse * 12, phase2 ? '255, 60, 140' : '150, 70, 255', 0.24 + pulse * 0.14 + cast * 0.12);
  ctx.restore();

  // Вращающиеся осколки-спутники
  const shards = phase2 ? 8 : 5;
  ctx.save();
  ctx.rotate(t * (phase2 ? 1.7 : 1.1));
  for (let i = 0; i < shards; i++) {
    const a = (i / shards) * TAU;
    const rr = 70 + Math.sin(t * 3 + i * 1.7) * 5;
    ctx.save();
    ctx.translate(Math.cos(a) * rr, Math.sin(a) * rr);
    ctx.rotate(a + t * 3);
    ctx.fillStyle = i % 2 === 0 ? (phase2 ? '#fb7185' : '#c084fc') : '#67e8f9';
    ctx.globalAlpha = 0.85;
    ctx.beginPath();
    ctx.moveTo(10, 0);
    ctx.lineTo(-4, 5);
    ctx.lineTo(-1, 0);
    ctx.lineTo(-4, -5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();

  // Рваная мантия
  const capeG = ctx.createLinearGradient(24, 0, -48, 0);
  capeG.addColorStop(0, phase2 ? '#7f1d4a' : '#5b21b6');
  capeG.addColorStop(0.45, phase2 ? '#3b0d2c' : '#31106e');
  capeG.addColorStop(1, '#0b0418');
  ctx.fillStyle = capeG;
  ctx.strokeStyle = phase2 ? '#f472b6' : '#8b5cf6';
  ctx.lineWidth = 2;
  ctx.globalAlpha = 0.95;
  ctx.beginPath();
  ctx.moveTo(14, -24);
  ctx.quadraticCurveTo(-14, -58, -42, -44 + Math.sin(t * 2.4) * 5);
  ctx.lineTo(-28, -30);
  ctx.quadraticCurveTo(-40, -22, -54, -12 + Math.sin(t * 2.1) * 6);
  ctx.lineTo(-34, -6);
  ctx.lineTo(-56, 8 + Math.sin(t * 2.7) * 6);
  ctx.lineTo(-34, 12);
  ctx.quadraticCurveTo(-40, 22, -48, 34 + Math.sin(t * 2.2) * 5);
  ctx.lineTo(-28, 28);
  ctx.quadraticCurveTo(-12, 56, 14, 24);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.globalAlpha = 1;

  // Внутренние прожилки мантии
  ctx.strokeStyle = phase2 ? 'rgba(251, 113, 133, 0.4)' : 'rgba(167, 139, 250, 0.4)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(8, -16);
  ctx.quadraticCurveTo(-16, -30, -34, -28);
  ctx.moveTo(6, 0);
  ctx.quadraticCurveTo(-20, 0, -44, 2);
  ctx.moveTo(8, 16);
  ctx.quadraticCurveTo(-16, 30, -32, 30);
  ctx.stroke();

  // Наплечники-рога
  for (const side of [-1, 1]) {
    const sp = ctx.createLinearGradient(0, side * 20, 0, side * 54);
    sp.addColorStop(0, phase2 ? '#9d174d' : '#4c1d95');
    sp.addColorStop(1, '#12061f');
    ctx.fillStyle = sp;
    ctx.strokeStyle = '#090312';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(12, side * 18);
    ctx.quadraticCurveTo(0, side * 50, -28, side * 58);
    ctx.quadraticCurveTo(-12, side * 40, -8, side * 26);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // Тёмное тело-ядро
  const coreBody = ctx.createRadialGradient(4, 0, 4, 0, 0, 30);
  coreBody.addColorStop(0, phase2 ? '#f472b6' : '#a78bfa');
  coreBody.addColorStop(0.5, '#3b0f70');
  coreBody.addColorStop(1, '#12061f');
  ctx.fillStyle = coreBody;
  ctx.strokeStyle = '#090312';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.ellipse(0, 0, 25, 22, 0, 0, TAU);
  ctx.fill();
  ctx.stroke();

  // Светящееся сердце Хаоса
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  glowCircle(ctx, 0, 0, 26 + cast * 14, phase2 ? '255, 90, 150' : '190, 120, 255', 0.75 + pulse * 0.25);
  ctx.fillStyle = '#fff0ff';
  ctx.beginPath();
  ctx.arc(0, 0, 7 + pulse * 2 + cast * 3, 0, TAU);
  ctx.fill();
  ctx.restore();

  // Голова в короне
  ctx.save();
  ctx.translate(22, 0);
  // Корона из рогов
  ctx.fillStyle = phase2 ? '#f9a8d4' : '#c4b5fd';
  ctx.strokeStyle = '#1e0b3a';
  ctx.lineWidth = 2.2;
  const crown = [
    [-6, -13, 22, -24, 12],
    [-8, -5, 30, -10, 10],
    [-8, 5, 30, 10, 10],
    [-6, 13, 22, 24, 12],
  ];
  for (const [x0, y0, x1, y1, w] of crown) {
    ctx.beginPath();
    ctx.moveTo(x0, y0 - 3);
    ctx.quadraticCurveTo((x0 + x1) / 2, y0 + (y1 - y0) * 0.2, x1, y1);
    ctx.quadraticCurveTo((x0 + x1) / 2 + 2, y0 + (y1 - y0) * 0.55 + w * 0.1, x0, y0 + 3.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  // Череп-корона
  const headG = ctx.createRadialGradient(2, 0, 1, 0, 0, 17);
  headG.addColorStop(0, phase2 ? '#7c2d58' : '#4c2a85');
  headG.addColorStop(1, '#12061f');
  ctx.fillStyle = headG;
  ctx.strokeStyle = '#090312';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.ellipse(0, 0, 16, 13.5, 0, 0, TAU);
  ctx.fill();
  ctx.stroke();
  // Глаза
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const eyeRgb = phase2 ? '255, 120, 170' : '216, 140, 255';
  glowCircle(ctx, 9, -5, 9, eyeRgb, 0.7 + pulse * 0.3);
  glowCircle(ctx, 9, 5, 9, eyeRgb, 0.7 + pulse * 0.3);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.ellipse(10, -5, 3, 2, 0.25, 0, TAU);
  ctx.ellipse(10, 5, 3, 2, -0.25, 0, TAU);
  ctx.fill();
  ctx.restore();
  ctx.restore();

  // Вспышка урона
  if (b.flash > 0) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    glowCircle(ctx, 0, 0, 70, '255, 235, 255', Math.min(0.7, b.flash * 3));
    ctx.restore();
  }
  // Оглушение
  if (b.stun > 0) {
    ctx.save();
    ctx.strokeStyle = 'rgba(253, 224, 71, 0.9)';
    ctx.lineWidth = 4;
    ctx.setLineDash([10, 8]);
    ctx.beginPath();
    ctx.arc(0, 0, 68, t * 4, t * 4 + TAU * 0.5);
    ctx.stroke();
    ctx.restore();
  }

  ctx.restore();
}

// ============================================================================
//  СНАРЯДЫ И ОРБЫ
// ============================================================================

export function drawArrow(ctx, p) {
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(p.angle);

  // Свечение
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const g = ctx.createLinearGradient(-34, 0, 18, 0);
  g.addColorStop(0, 'rgba(94, 234, 212, 0)');
  g.addColorStop(0.7, 'rgba(94, 234, 212, 0.5)');
  g.addColorStop(1, 'rgba(220, 255, 250, 0.85)');
  ctx.strokeStyle = g;
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-34, 0);
  ctx.lineTo(12, 0);
  ctx.stroke();
  ctx.restore();

  // Древко
  ctx.strokeStyle = '#f3e2b3';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(-16, 0);
  ctx.lineTo(12, 0);
  ctx.stroke();
  // Наконечник
  ctx.fillStyle = '#d7fff9';
  ctx.strokeStyle = '#0f766e';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(21, 0);
  ctx.lineTo(9, -4.5);
  ctx.lineTo(11, 0);
  ctx.lineTo(9, 4.5);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // Оперение
  ctx.fillStyle = '#5eead4';
  ctx.beginPath();
  ctx.moveTo(-16, 0);
  ctx.lineTo(-22, -4);
  ctx.lineTo(-10, -2);
  ctx.closePath();
  ctx.moveTo(-16, 0);
  ctx.lineTo(-22, 4);
  ctx.lineTo(-10, 2);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

export function drawEnemyOrb(ctx, p, time) {
  const t = time + (p.seed || 0);
  const pulse = 1 + Math.sin(t * 14) * 0.12;
  const rgb = p.rgb || '244, 114, 182';
  ctx.save();
  ctx.translate(p.x, p.y);

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  // Хвост
  const sp = Math.hypot(p.vx, p.vy) || 1;
  const tailX = (-p.vx / sp) * 26;
  const tailY = (-p.vy / sp) * 26;
  const tg = ctx.createLinearGradient(0, 0, tailX, tailY);
  tg.addColorStop(0, `rgba(${rgb}, 0.55)`);
  tg.addColorStop(1, `rgba(${rgb}, 0)`);
  ctx.strokeStyle = tg;
  ctx.lineWidth = p.radius * 1.4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(tailX, tailY);
  ctx.stroke();

  glowCircle(ctx, 0, 0, p.radius * 3.4 * pulse, rgb, 0.6);
  ctx.restore();

  // Ядро
  const cg = ctx.createRadialGradient(-p.radius * 0.25, -p.radius * 0.25, 1, 0, 0, p.radius * 1.15);
  cg.addColorStop(0, '#ffffff');
  cg.addColorStop(0.45, `rgba(${rgb}, 1)`);
  cg.addColorStop(1, `rgba(${rgb}, 0.55)`);
  ctx.fillStyle = cg;
  ctx.beginPath();
  ctx.arc(0, 0, p.radius * pulse, 0, TAU);
  ctx.fill();

  ctx.strokeStyle = `rgba(255, 240, 255, 0.75)`;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(0, 0, p.radius * 0.55, t * 5, t * 5 + 4.2);
  ctx.stroke();
  ctx.restore();
}

export function drawXpOrb(ctx, orb, time) {
  const t = time + (orb.seed || 0);
  const pulse = 1 + Math.sin(t * 6) * 0.15;
  const s = orb.size || 1;
  ctx.save();
  ctx.translate(orb.x, orb.y);
  const rgb = orb.big ? '251, 191, 36' : '110, 231, 183';
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  glowCircle(ctx, 0, 0, 15 * s * pulse, rgb, 0.7);
  ctx.restore();
  ctx.fillStyle = orb.big ? '#fef3c7' : '#d1fae5';
  ctx.beginPath();
  // Кристалл-ромб
  const r = 4.6 * s * pulse;
  ctx.moveTo(0, -r * 1.4);
  ctx.lineTo(r, 0);
  ctx.lineTo(0, r * 1.4);
  ctx.lineTo(-r, 0);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = orb.big ? '#f59e0b' : '#10b981';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.restore();
}

// ============================================================================
//  ПРЕВЬЮ КЛАССА ДЛЯ ЭКРАНА ВЫБОРА
// ============================================================================

export function renderClassPreview(canvas, classId) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const cssW = canvas.clientWidth || 260;
  const cssH = canvas.clientHeight || 220;
  canvas.width = Math.round(cssW * dpr);
  canvas.height = Math.round(cssH * dpr);
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const accents = {
    archer: { rgb: '94, 234, 212', bg: 'rgba(20, 78, 74, 0.75)', ring: '#5eead4' },
    swordsman: { rgb: '251, 191, 36', bg: 'rgba(96, 50, 14, 0.7)', ring: '#fbbf24' },
    mage: { rgb: '192, 132, 252', bg: 'rgba(74, 28, 114, 0.75)', ring: '#c084fc' },
    guardian: { rgb: '96, 165, 250', bg: 'rgba(22, 48, 104, 0.75)', ring: '#60a5fa' },
    assassin: { rgb: '244, 114, 182', bg: 'rgba(92, 22, 58, 0.75)', ring: '#f472b6' },
    support: { rgb: '253, 230, 138', bg: 'rgba(94, 66, 18, 0.72)', ring: '#fde68a' },
  };
  const palette = accents[classId] || accents.archer;
  const accent = palette.rgb;
  const cx = cssW * 0.5;
  const cy = cssH * 0.56;

  // Фон
  ctx.clearRect(0, 0, cssW, cssH);
  const bg = ctx.createRadialGradient(cx, cy, 10, cx, cy, cssW * 0.62);
  bg.addColorStop(0, palette.bg);
  bg.addColorStop(0.6, 'rgba(22, 16, 36, 0.5)');
  bg.addColorStop(1, 'rgba(10, 8, 18, 0)');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, cssW, cssH);

  // Магический круг-подиум
  ctx.save();
  ctx.translate(cx, cy + cssH * 0.27);
  ctx.scale(1, 0.32);
  ctx.strokeStyle = `rgba(${accent}, 0.55)`;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(0, 0, cssW * 0.3, 0, TAU);
  ctx.stroke();
  ctx.setLineDash([10, 8]);
  ctx.strokeStyle = `rgba(${accent}, 0.35)`;
  ctx.beginPath();
  ctx.arc(0, 0, cssW * 0.24, 0, TAU);
  ctx.stroke();
  ctx.restore();

  // Свечение позади героя
  const glow = ctx.createRadialGradient(cx, cy, 4, cx, cy, cssW * 0.36);
  glow.addColorStop(0, `rgba(${accent}, 0.35)`);
  glow.addColorStop(1, `rgba(${accent}, 0)`);
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, cssW, cssH);

  // Искры
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * TAU + 0.4;
    const rr = cssW * (0.2 + ((i * 37) % 13) / 45);
    const px = cx + Math.cos(a) * rr;
    const py = cy - 6 + Math.sin(a) * rr * 0.72;
    const size = 1 + ((i * 7) % 3) * 0.7;
    ctx.fillStyle = `rgba(${accent}, ${0.25 + ((i * 13) % 5) * 0.1})`;
    ctx.beginPath();
    ctx.arc(px, py, size, 0, TAU);
    ctx.fill();
  }

  const scale = Math.min(cssW / 150, cssH / 135);
  ctx.save();
  ctx.translate(cx - 8, cy - 2);
  ctx.scale(scale, scale);
  // Тень
  ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
  ctx.beginPath();
  ctx.ellipse(0, 30, 36, 11, 0, 0, TAU);
  ctx.fill();
  drawHero(ctx, {
    classId,
    facing: -0.35,
    time: 1.2,
    moving: false,
    movePhase: 0,
    attackTimer: 0,
    slashProgress: -1,
    slashArc: 2.3,
    hurtFlash: 0,
    iframes: 0,
  });
  ctx.restore();
}

// ============================================================================
//  ГЕРОИ 2.0 — МАГ, ЗАЩИТНИК, УБИЙЦА, ЖРИЦА
// ============================================================================

function drawMage(ctx, s, time, bob) {
  ctx.save();
  ctx.translate(0, bob);
  // Мантия-шлейф
  const sway = Math.sin(time * 4.4 + (s.movePhase || 0)) * 3;
  const robe = ctx.createLinearGradient(-34, 0, 12, 0);
  robe.addColorStop(0, 'rgba(43, 17, 82, 0.35)');
  robe.addColorStop(0.45, '#4c1d95');
  robe.addColorStop(1, '#7c3aed');
  ctx.fillStyle = robe;
  ctx.strokeStyle = '#1e1038';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(-2, -13);
  ctx.quadraticCurveTo(-22, -22 + sway, -38, -12 + sway);
  ctx.quadraticCurveTo(-29, -2 + sway, -40, 6 + sway);
  ctx.quadraticCurveTo(-26, 10 + sway, -34, 20 + sway);
  ctx.quadraticCurveTo(-16, 19, -2, 12);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Посох с кристаллом
  ctx.save();
  ctx.translate(2, -15);
  ctx.rotate(-0.35);
  ctx.strokeStyle = '#4a2f1c';
  ctx.lineWidth = 3.6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(2, 20);
  ctx.lineTo(10, -26);
  ctx.stroke();
  ctx.restore();
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const crystal = 0.7 + Math.sin(time * 5) * 0.3;
  glowCircle(ctx, 13, -34, 17, '192, 132, 252', 0.45 + crystal * 0.35);
  ctx.restore();
  ctx.fillStyle = '#e9d5ff';
  ctx.strokeStyle = '#7c3aed';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(13, -43);
  ctx.lineTo(19, -34);
  ctx.lineTo(13, -25);
  ctx.lineTo(7, -34);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Тело
  const body = ctx.createRadialGradient(-4, -4, 2, 0, 0, 21);
  body.addColorStop(0, '#8b5cf6');
  body.addColorStop(0.55, '#5b21b6');
  body.addColorStop(1, '#2e1065');
  ctx.fillStyle = body;
  ctx.strokeStyle = '#1b0b3b';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.ellipse(0, 0, 17, 16, 0, 0, TAU);
  ctx.fill();
  ctx.stroke();
  // Рунический пояс и наплечники
  ctx.strokeStyle = '#f0abfc';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.arc(0, 2, 9, 0.2, Math.PI - 0.2);
  ctx.stroke();
  for (const side of [-1, 1]) {
    ctx.fillStyle = '#4c1d95';
    ctx.strokeStyle = '#1b0b3b';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.ellipse(-2, side * 13, 8, 5, side * 0.45, 0, TAU);
    ctx.fill();
    ctx.stroke();
  }
  // Голова-капюшон
  ctx.fillStyle = '#3b147a';
  ctx.strokeStyle = '#17092f';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(1, -12);
  ctx.quadraticCurveTo(17, -11, 18, 0);
  ctx.quadraticCurveTo(17, 11, 1, 12);
  ctx.quadraticCurveTo(5, 0, 1, -12);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // Глаза
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  glowCircle(ctx, 9, -4, 6, '216, 180, 254', 0.75);
  glowCircle(ctx, 9, 4, 6, '216, 180, 254', 0.75);
  ctx.fillStyle = '#f5e8ff';
  ctx.beginPath();
  ctx.arc(10, -4, 2, 0, TAU);
  ctx.arc(10, 4, 2, 0, TAU);
  ctx.fill();
  ctx.restore();
  // Парящая сфера
  const orbY = Math.sin(time * 3.4) * 3;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  glowCircle(ctx, 22, orbY, 10, '192, 132, 252', 0.7);
  ctx.fillStyle = '#f3e8ff';
  ctx.beginPath();
  ctx.arc(22, orbY, 3.4, 0, TAU);
  ctx.fill();
  ctx.restore();
  ctx.restore();
}

function drawGuardian(ctx, s, time, bob) {
  ctx.save();
  ctx.translate(0, bob);
  const breathe = Math.sin(time * 2.8) * 0.8;
  // Тяжёлый плащ
  ctx.fillStyle = '#172554';
  ctx.strokeStyle = '#0b1228';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(-4, -15);
  ctx.quadraticCurveTo(-24, -20, -32, -10);
  ctx.lineTo(-29, 0);
  ctx.lineTo(-35, 10);
  ctx.quadraticCurveTo(-20, 16, -4, 14);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Броня
  const armor = ctx.createRadialGradient(-4, -4, 2, 0, 0, 23);
  armor.addColorStop(0, '#93c5fd');
  armor.addColorStop(0.45, '#3b82f6');
  armor.addColorStop(1, '#1e3a8a');
  ctx.fillStyle = armor;
  ctx.strokeStyle = '#0f1f4a';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.ellipse(0, 0, 20 + breathe * 0.4, 18 + breathe * 0.4, 0, 0, TAU);
  ctx.fill();
  ctx.stroke();
  // Наплечники-плиты
  for (const side of [-1, 1]) {
    ctx.fillStyle = '#60a5fa';
    ctx.strokeStyle = '#12275c';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(-2, side * 16, 10, 7, side * 0.35, 0, TAU);
    ctx.fill();
    ctx.stroke();
  }
  // Шлем с гребнем
  ctx.fillStyle = '#3b82f6';
  ctx.strokeStyle = '#0f1f4a';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.arc(7, 0, 12, -Math.PI / 2, Math.PI / 2);
  ctx.lineTo(2, 9);
  ctx.lineTo(2, -9);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = '#dbeafe';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(12, 0);
  ctx.lineTo(17, 0);
  ctx.stroke();
  // Глазная щель
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  glowCircle(ctx, 10, 0, 9, '125, 211, 252', 0.8);
  ctx.fillStyle = '#e0f2fe';
  ctx.fillRect(10, -4, 4, 1.8);
  ctx.fillRect(10, 2.2, 4, 1.8);
  ctx.restore();
  // Башенный щит впереди
  ctx.save();
  ctx.translate(19, 2);
  ctx.fillStyle = '#1d4ed8';
  ctx.strokeStyle = '#dbeafe';
  ctx.lineWidth = 2.8;
  ctx.beginPath();
  ctx.moveTo(0, -19);
  ctx.quadraticCurveTo(15, -15, 14, 0);
  ctx.quadraticCurveTo(13, 16, 0, 22);
  ctx.quadraticCurveTo(-13, 16, -14, 0);
  ctx.quadraticCurveTo(-15, -15, 0, -19);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = '#93c5fd';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, -12);
  ctx.lineTo(0, 14);
  ctx.moveTo(-8, 0);
  ctx.lineTo(8, 0);
  ctx.stroke();
  ctx.restore();
  ctx.restore();
}

function drawAssassin(ctx, s, time, bob) {
  ctx.save();
  ctx.translate(0, bob);
  const t = time + (s.movePhase || 0);
  const sway = Math.sin(t * 6) * 3;
  // Тёмный рваный плащ
  const cloak = ctx.createLinearGradient(-36, 0, 6, 0);
  cloak.addColorStop(0, 'rgba(60, 12, 40, 0.25)');
  cloak.addColorStop(0.5, '#4a1032');
  cloak.addColorStop(1, '#9d174d');
  ctx.fillStyle = cloak;
  ctx.strokeStyle = '#260718';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-1, -12);
  ctx.quadraticCurveTo(-21, -22 + sway, -38, -8 + sway);
  ctx.lineTo(-29, -1 + sway * 0.5);
  ctx.lineTo(-41, 8 + sway);
  ctx.lineTo(-26, 10 + sway * 0.5);
  ctx.lineTo(-34, 20 + sway);
  ctx.quadraticCurveTo(-14, 17, -1, 12);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // Тело
  const body = ctx.createRadialGradient(-3, -3, 2, 0, 0, 19);
  body.addColorStop(0, '#f472b6');
  body.addColorStop(0.45, '#9d174d');
  body.addColorStop(1, '#3b0a24');
  ctx.fillStyle = body;
  ctx.strokeStyle = '#1c0510';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.ellipse(0, 0, 16, 14, 0, 0, TAU);
  ctx.fill();
  ctx.stroke();
  // Маска
  ctx.fillStyle = '#1f0614';
  ctx.strokeStyle = '#fb7185';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.ellipse(8, 0, 9, 8, 0, 0, TAU);
  ctx.fill();
  ctx.stroke();
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  glowCircle(ctx, 11, -3.5, 5, '251, 113, 133', 0.8);
  glowCircle(ctx, 11, 3.5, 5, '251, 113, 133', 0.8);
  ctx.fillStyle = '#fecdd3';
  ctx.fillRect(10, -4.5, 4, 1.6);
  ctx.fillRect(10, 2.9, 4, 1.6);
  ctx.restore();
  // Два клинка
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(8, side * 12);
    ctx.rotate(side * 0.25 + (s.slashProgress >= 0 ? (s.slashProgress - 0.5) * side * 0.8 : 0));
    ctx.fillStyle = '#fbcfe8';
    ctx.strokeStyle = '#831843';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(0, -3);
    ctx.quadraticCurveTo(28, -7, 42, 0);
    ctx.quadraticCurveTo(26, 5, 0, 3);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
}

function drawSupport(ctx, s, time, bob) {
  ctx.save();
  ctx.translate(0, bob);
  const t = time;
  // Сияющий ореол
  ctx.save();
  ctx.translate(4, -25 + Math.sin(t * 2.2) * 1.5);
  ctx.rotate(t * 0.5);
  ctx.strokeStyle = 'rgba(253, 230, 138, 0.9)';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.ellipse(0, 0, 15, 5, 0, 0, TAU);
  ctx.stroke();
  ctx.restore();
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  glowCircle(ctx, 2, -6, 34, '253, 230, 138', 0.2 + Math.sin(t * 3) * 0.05);
  ctx.restore();

  // Светлая мантия
  const robe = ctx.createLinearGradient(-30, 0, 10, 0);
  robe.addColorStop(0, 'rgba(120, 86, 24, 0.3)');
  robe.addColorStop(0.5, '#92400e');
  robe.addColorStop(1, '#fde68a');
  ctx.fillStyle = robe;
  ctx.strokeStyle = '#4a2c0a';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-2, -12);
  ctx.quadraticCurveTo(-20, -20, -32, -8);
  ctx.quadraticCurveTo(-25, 0, -32, 10);
  ctx.quadraticCurveTo(-16, 17, -2, 12);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // Тело
  const body = ctx.createRadialGradient(-3, -4, 2, 0, 0, 20);
  body.addColorStop(0, '#fef3c7');
  body.addColorStop(0.5, '#fbbf24');
  body.addColorStop(1, '#92400e');
  ctx.fillStyle = body;
  ctx.strokeStyle = '#4a2c0a';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.ellipse(0, 0, 17, 15, 0, 0, TAU);
  ctx.fill();
  ctx.stroke();
  // Голова и закрытые глаза
  ctx.fillStyle = '#fde68a';
  ctx.strokeStyle = '#78350f';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(6, 0, 9.5, 0, TAU);
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = '#78350f';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(9, -3.2, 2.4, 0.15, Math.PI - 0.15);
  ctx.arc(9, 3.2, 2.4, 0.15, Math.PI - 0.15);
  ctx.stroke();
  // Посох-светильник
  ctx.strokeStyle = '#78350f';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(-2, 16);
  ctx.lineTo(-2, -24);
  ctx.stroke();
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  glowCircle(ctx, -2, -29, 15, '253, 224, 71', 0.75);
  ctx.fillStyle = '#fffbeb';
  ctx.beginPath();
  ctx.arc(-2, -29, 4.5, 0, TAU);
  ctx.fill();
  ctx.restore();
  // Круговые руны вокруг
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = `rgba(253, 230, 138, ${0.35 + Math.sin(t * 4) * 0.12})`;
  ctx.lineWidth = 1.5;
  ctx.setLineDash([5, 8]);
  ctx.lineDashOffset = -t * 22;
  ctx.beginPath();
  ctx.arc(0, 0, 27, 0, TAU);
  ctx.stroke();
  ctx.restore();
  ctx.restore();
}

// ============================================================================
//  ВРАГИ 2.0 — Гончая, Громила, Культист, Глашатай, Элита
// ============================================================================

function drawEnemyStatus(ctx, e, time) {
  if (e.flash > 0) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    glowCircle(ctx, 0, 0, 32, '255, 240, 220', Math.min(0.9, e.flash * 4));
    ctx.restore();
  }
  if (e.stun > 0) {
    ctx.save();
    ctx.strokeStyle = 'rgba(253, 224, 71, 0.9)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 26, time * 6, time * 6 + 1.4);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, 26, time * 6 + Math.PI, time * 6 + Math.PI + 1.4);
    ctx.stroke();
    ctx.restore();
  }
}

export function drawRunner(ctx, e, time) {
  const scale = e.radius / 15;
  const t = time + (e.seed || 0);
  const wind = e.state === 'windup' ? clamp(1 - e.stateTimer / (e.windupDuration || 0.28), 0, 1) : 0;
  ctx.save();
  ctx.rotate(e.facing);
  ctx.scale(scale, scale);
  // Шлейф скорости
  if (e.state === 'lunge') {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createLinearGradient(-48, 0, 10, 0);
    g.addColorStop(0, 'rgba(244, 114, 182, 0)');
    g.addColorStop(1, 'rgba(244, 114, 182, 0.45)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(-48, -7);
    ctx.lineTo(8, -13);
    ctx.lineTo(8, 13);
    ctx.lineTo(-48, 7);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  // Ноги
  ctx.strokeStyle = '#4a0d2e';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  const gait = Math.sin(t * 18) * 4;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(-8, side * 8);
    ctx.lineTo(-16 + gait * side, side * 15);
    ctx.moveTo(7, side * 8);
    ctx.lineTo(14 - gait * side, side * 15);
    ctx.stroke();
  }
  // Тело
  const body = ctx.createLinearGradient(-20, 0, 20, 0);
  body.addColorStop(0, '#5b1238');
  body.addColorStop(0.55, '#be185d');
  body.addColorStop(1, '#f472b6');
  ctx.fillStyle = body;
  ctx.strokeStyle = '#2a0618';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(-2, 0, 21, 10 + wind * 1.5, 0, 0, TAU);
  ctx.fill();
  ctx.stroke();
  // Шипы на спине
  ctx.fillStyle = '#f9a8d4';
  for (let i = 0; i < 4; i++) {
    const px = -14 + i * 7;
    ctx.beginPath();
    ctx.moveTo(px - 3, -5);
    ctx.lineTo(px, -14 - (i === 1 || i === 2 ? 3 : 0));
    ctx.lineTo(px + 3, -5);
    ctx.closePath();
    ctx.fill();
  }
  // Голова с пастью
  ctx.fillStyle = '#9d174d';
  ctx.strokeStyle = '#2a0618';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(13, -8);
  ctx.lineTo(28 + wind * 3, -4);
  ctx.lineTo(24, 0);
  ctx.lineTo(29 + wind * 3, 5);
  ctx.lineTo(13, 8);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#fecdd3';
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.moveTo(22 + i * 2, -3 + i * 2);
    ctx.lineTo(27 + i * 2, -1 + i * 3);
    ctx.lineTo(21 + i * 2, 1 + i * 2);
    ctx.closePath();
    ctx.fill();
  }
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  glowCircle(ctx, 19, -3, 6, '255, 120, 180', 0.8);
  ctx.fillStyle = '#ffe4f0';
  ctx.beginPath();
  ctx.arc(19, -3, 1.8, 0, TAU);
  ctx.fill();
  ctx.restore();
  drawEnemyStatus(ctx, e, t);
  ctx.restore();
}

export function drawBrute(ctx, e, time) {
  const scale = e.radius / 24;
  const t = time + (e.seed || 0);
  const wind = e.state === 'windup' ? clamp(1 - e.stateTimer / (e.windupDuration || 0.78), 0, 1) : 0;
  const slam = e.state === 'slam' ? 1 : 0;
  ctx.save();
  ctx.rotate(e.facing);
  ctx.scale(scale, scale);

  // Телеграф замаха
  if (e.state === 'windup') {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const rr = (e.slamRadius || 96) * (0.45 + wind * 0.55);
    const g = ctx.createRadialGradient(0, 0, rr * 0.2, 0, 0, rr);
    g.addColorStop(0, 'rgba(249, 115, 22, 0.05)');
    g.addColorStop(0.75, `rgba(249, 115, 22, ${0.12 + wind * 0.16})`);
    g.addColorStop(1, `rgba(251, 191, 36, ${0.22 + wind * 0.28})`);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, rr, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  // Огромная спина/плечи
  const body = ctx.createRadialGradient(-6, -7, 3, 0, 0, 29);
  body.addColorStop(0, wind > 0.4 ? '#fdba74' : '#c2410c');
  body.addColorStop(0.5, '#7c2d12');
  body.addColorStop(1, '#2a0c04');
  ctx.fillStyle = body;
  ctx.strokeStyle = '#1c0702';
  ctx.lineWidth = 2.8;
  ctx.beginPath();
  ctx.ellipse(-2, 0, 25 + slam * 1.5, 23 + Math.sin(t * 2.5) * 0.8, 0, 0, TAU);
  ctx.fill();
  ctx.stroke();
  // Шипы-наплечники
  ctx.fillStyle = '#431407';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(-8, side * 17);
    ctx.lineTo(-20, side * 30);
    ctx.lineTo(2, side * 23);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  // Доспешные пластины
  ctx.strokeStyle = 'rgba(253, 186, 116, 0.45)';
  ctx.lineWidth = 2;
  for (let i = -1; i <= 1; i++) {
    ctx.beginPath();
    ctx.arc(-5, 0, 12 + i * 5, -1.05, 1.05);
    ctx.stroke();
  }
  // Маленькая голова
  ctx.fillStyle = '#9a3412';
  ctx.strokeStyle = '#1c0702';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(13, 0, 10, 9, 0, 0, TAU);
  ctx.fill();
  ctx.stroke();
  // Глаза
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  glowCircle(ctx, 16, -3.5, 6, '251, 146, 60', 0.8);
  ctx.fillStyle = '#ffedd5';
  ctx.beginPath();
  ctx.arc(16, -3.5, 2, 0, TAU);
  ctx.arc(16, 3.5, 2, 0, TAU);
  ctx.fill();
  ctx.restore();
  // Дубина
  ctx.save();
  ctx.translate(12, 18);
  ctx.rotate((wind * -1.1 + slam * 0.9) + 0.3);
  ctx.strokeStyle = '#3f2412';
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(27, 0);
  ctx.stroke();
  ctx.fillStyle = '#78350f';
  ctx.strokeStyle = '#1c0702';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(30, 0, 12, 0, TAU);
  ctx.fill();
  ctx.stroke();
  for (let i = 0; i < 5; i++) {
    const a = -1.2 + i * 0.6;
    ctx.beginPath();
    ctx.moveTo(30 + Math.cos(a) * 10, Math.sin(a) * 10);
    ctx.lineTo(30 + Math.cos(a) * 19, Math.sin(a) * 19);
    ctx.lineTo(30 + Math.cos(a + 0.18) * 10, Math.sin(a + 0.18) * 10);
    ctx.closePath();
    ctx.fillStyle = '#fdba74';
    ctx.fill();
  }
  ctx.restore();
  drawEnemyStatus(ctx, e, t);
  ctx.restore();
}

export function drawCaster(ctx, e, time) {
  const scale = e.radius / 16;
  const t = time + (e.seed || 0);
  const wind = e.state === 'windup' ? clamp(1 - e.stateTimer / (e.windupDuration || 0.7), 0, 1) : 0;
  ctx.save();
  ctx.rotate(e.facing);
  ctx.scale(scale, scale);
  // Прицельная линия
  if (e.state === 'windup') {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = `rgba(56, 189, 248, ${0.12 + wind * 0.38})`;
    ctx.lineWidth = 1.6 + wind * 1.6;
    ctx.setLineDash([8, 10]);
    ctx.lineDashOffset = -time * 70;
    ctx.beginPath();
    ctx.moveTo(16, 0);
    ctx.lineTo(e.preferredRange || 360, 0);
    ctx.stroke();
    ctx.restore();
  }
  // Тёмная мантия
  ctx.fillStyle = '#0c2d57';
  ctx.strokeStyle = '#05152b';
  ctx.lineWidth = 2;
  const sway = Math.sin(t * 4) * 2.5;
  ctx.beginPath();
  ctx.moveTo(2, -11);
  ctx.quadraticCurveTo(-16, -18, -24, -6 + sway);
  ctx.lineTo(-18, 0 + sway * 0.4);
  ctx.lineTo(-24, 9 + sway);
  ctx.quadraticCurveTo(-8, 14, 4, 10);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // Тело
  const body = ctx.createRadialGradient(-2, -2, 2, 0, 0, 17);
  body.addColorStop(0, '#38bdf8');
  body.addColorStop(0.5, '#1d4ed8');
  body.addColorStop(1, '#0b1f4d');
  ctx.fillStyle = body;
  ctx.strokeStyle = '#061332';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(0, 0, 14, 13, 0, 0, TAU);
  ctx.fill();
  ctx.stroke();
  // Капюшон
  ctx.fillStyle = '#12356f';
  ctx.strokeStyle = '#061332';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, -10);
  ctx.quadraticCurveTo(15, -9, 15, 0);
  ctx.quadraticCurveTo(15, 9, 0, 10);
  ctx.quadraticCurveTo(5, 0, 0, -10);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // Светящиеся глаза
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  glowCircle(ctx, 8, -3.5, 5, '125, 211, 252', 0.85);
  glowCircle(ctx, 8, 3.5, 5, '125, 211, 252', 0.85);
  ctx.fillStyle = '#e0f2fe';
  ctx.beginPath();
  ctx.arc(9, -3.5, 1.7, 0, TAU);
  ctx.arc(9, 3.5, 1.7, 0, TAU);
  ctx.fill();
  ctx.restore();
  // Сфера заклинания
  const orbR = 4 + wind * 7;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  glowCircle(ctx, 20, 10, orbR * 2.4, '56, 189, 248', 0.35 + wind * 0.45);
  ctx.fillStyle = '#e0f2fe';
  ctx.beginPath();
  ctx.arc(20, 10, orbR * 0.65, 0, TAU);
  ctx.fill();
  ctx.restore();
  drawEnemyStatus(ctx, e, t);
  ctx.restore();
}

export function drawSupportEnemy(ctx, e, time) {
  const scale = e.radius / 18;
  const t = time + (e.seed || 0);
  const wind = e.state === 'windup' ? clamp(1 - e.stateTimer / (e.windupDuration || 0.5), 0, 1) : 0;
  ctx.save();
  ctx.rotate(e.facing);
  ctx.scale(scale, scale);
  // Аура поддержки
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const pulse = 0.5 + Math.sin(t * 5) * 0.5;
  glowCircle(ctx, 0, 0, 42 + pulse * 8, '250, 204, 21', 0.16 + pulse * 0.12 + wind * 0.15);
  ctx.restore();
  // Парящий плащ
  ctx.fillStyle = '#713f12';
  ctx.strokeStyle = '#2c1803';
  ctx.lineWidth = 2;
  const sway = Math.sin(t * 3.8) * 3;
  ctx.beginPath();
  ctx.moveTo(4, -10);
  ctx.quadraticCurveTo(-13, -16, -22, -5 + sway);
  ctx.lineTo(-15, 0);
  ctx.lineTo(-21, 8 + sway);
  ctx.quadraticCurveTo(-6, 12, 5, 9);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // Тело
  const body = ctx.createRadialGradient(-2, -3, 2, 0, 0, 18);
  body.addColorStop(0, '#fef08a');
  body.addColorStop(0.5, '#eab308');
  body.addColorStop(1, '#713f12');
  ctx.fillStyle = body;
  ctx.strokeStyle = '#3b2106';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(0, 0, 15, 13, 0, 0, TAU);
  ctx.fill();
  ctx.stroke();
  // Маска-лицо
  ctx.fillStyle = '#422006';
  ctx.strokeStyle = '#fde047';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(6, 0, 8, 0, TAU);
  ctx.fill();
  ctx.stroke();
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  glowCircle(ctx, 9, 0, 8, '253, 224, 71', 0.75);
  ctx.fillStyle = '#fef9c3';
  ctx.beginPath();
  ctx.arc(9, -3, 1.6, 0, TAU);
  ctx.arc(9, 3, 1.6, 0, TAU);
  ctx.fill();
  ctx.restore();
  // Знамя-глашатай
  ctx.strokeStyle = '#3f2412';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(-2, 14);
  ctx.lineTo(-2, -28);
  ctx.stroke();
  ctx.fillStyle = wind > 0.4 ? '#fef08a' : '#facc15';
  ctx.strokeStyle = '#713f12';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(-2, -28);
  ctx.lineTo(16, -23 + Math.sin(t * 8) * 2);
  ctx.lineTo(8, -18);
  ctx.lineTo(16, -13 + Math.sin(t * 8 + 1) * 2);
  ctx.lineTo(-2, -17);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  drawEnemyStatus(ctx, e, t);
  ctx.restore();
}

export function drawElite(ctx, e, time) {
  const scale = e.radius / 29;
  const t = time + (e.seed || 0);
  const wind = e.state === 'windup' ? clamp(1 - e.stateTimer / (e.windupDuration || 0.62), 0, 1) : 0;
  ctx.save();
  ctx.rotate(e.facing);
  ctx.scale(scale, scale);

  // Тёмная аура
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const pulse = 0.5 + Math.sin(t * 4.5) * 0.5;
  glowCircle(ctx, 0, 0, 52 + pulse * 9, '239, 68, 68', 0.22 + pulse * 0.12 + wind * 0.15);
  ctx.restore();

  // Радиальный телеграф
  if (e.state === 'windup' && e.attackMode === 'radial') {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = `rgba(248, 113, 113, ${0.22 + wind * 0.45})`;
    ctx.lineWidth = 3;
    ctx.setLineDash([10, 10]);
    ctx.lineDashOffset = -t * 40;
    ctx.beginPath();
    ctx.arc(0, 0, (e.slamRadius || 126) * (0.5 + wind * 0.5), 0, TAU);
    ctx.stroke();
    ctx.restore();
  }

  // Плащ-крылья
  ctx.fillStyle = '#1f0a0a';
  ctx.strokeStyle = '#080202';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(-4, -18);
  ctx.quadraticCurveTo(-26, -34, -42, -16);
  ctx.lineTo(-28, -5);
  ctx.lineTo(-40, 8);
  ctx.lineTo(-24, 12);
  ctx.lineTo(-30, 28);
  ctx.quadraticCurveTo(-12, 22, -2, 16);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Массивная броня
  const armor = ctx.createRadialGradient(-4, -4, 3, 0, 0, 27);
  armor.addColorStop(0, '#f87171');
  armor.addColorStop(0.4, '#991b1b');
  armor.addColorStop(1, '#2a0606');
  ctx.fillStyle = armor;
  ctx.strokeStyle = '#160202';
  ctx.lineWidth = 2.8;
  ctx.beginPath();
  ctx.ellipse(0, 0, 24, 23, 0, 0, TAU);
  ctx.fill();
  ctx.stroke();
  // Шипастые наплечники
  for (const side of [-1, 1]) {
    ctx.fillStyle = '#450a0a';
    ctx.strokeStyle = '#fca5a5';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-5, side * 18);
    ctx.lineTo(-16, side * 31);
    ctx.lineTo(8, side * 24);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  // Рогатый шлем
  ctx.fillStyle = '#7f1d1d';
  ctx.strokeStyle = '#160202';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.ellipse(9, 0, 12, 11, 0, 0, TAU);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#fecaca';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(5, side * 8);
    ctx.quadraticCurveTo(12, side * 24, 20, side * 27);
    ctx.quadraticCurveTo(15, side * 17, 14, side * 8);
    ctx.closePath();
    ctx.fill();
  }
  // Пылающие глаза
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  glowCircle(ctx, 14, -4, 7, '248, 113, 113', 0.9);
  glowCircle(ctx, 14, 4, 7, '248, 113, 113', 0.9);
  ctx.fillStyle = '#fff1f2';
  ctx.beginPath();
  ctx.arc(15, -4, 2.2, 0, TAU);
  ctx.arc(15, 4, 2.2, 0, TAU);
  ctx.fill();
  ctx.restore();
  // Руун-клинок
  ctx.save();
  ctx.translate(10, 16);
  ctx.rotate(-0.5 + wind * -0.8);
  ctx.fillStyle = '#fee2e2';
  ctx.strokeStyle = '#7f1d1d';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, -4);
  ctx.quadraticCurveTo(34, -7, 46, 0);
  ctx.quadraticCurveTo(30, 5, 0, 4);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
  drawEnemyStatus(ctx, e, t);
  ctx.restore();
}

// ============================================================================
//  БОСС 2.0 — Ткач Бездны
// ============================================================================

export function drawWeaver(ctx, b, time) {
  const phase2 = b.phase >= 2;
  const t = time + (b.seed || 0);
  const pulse = 0.5 + Math.sin(t * (phase2 ? 6 : 3.5)) * 0.5;
  const wind = b.telegraphing ? 1 : 0;
  const accent = phase2 ? '244, 63, 94' : '168, 85, 247';
  ctx.save();
  ctx.rotate(b.facing || 0);

  // Паучья аура
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  glowCircle(ctx, 0, 0, 88 + pulse * 12, accent, 0.2 + pulse * 0.12 + wind * 0.12);
  ctx.restore();

  // Восемь суставчатых лап
  ctx.lineCap = 'round';
  for (let i = 0; i < 8; i++) {
    const side = i < 4 ? -1 : 1;
    const idx = i % 4;
    const baseX = -20 + idx * 14;
    const baseY = side * 26;
    const swing = Math.sin(t * (phase2 ? 7 : 4.5) + i * 1.3) * 8;
    const midX = baseX - 18 + idx * 6;
    const midY = side * (54 + idx * 3) + swing;
    const tipX = baseX + 8 + idx * 10;
    const tipY = side * (82 + idx * 5) - swing * 0.5;
    ctx.strokeStyle = '#2e1065';
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.moveTo(baseX, baseY);
    ctx.lineTo(midX, midY);
    ctx.lineTo(tipX, tipY);
    ctx.stroke();
    ctx.strokeStyle = phase2 ? '#fb7185' : '#c084fc';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(baseX, baseY);
    ctx.lineTo(midX, midY);
    ctx.lineTo(tipX, tipY);
    ctx.stroke();
  }

  // Брюшко с узором паутины
  const abdomen = ctx.createRadialGradient(-32, -8, 4, -30, 0, 42);
  abdomen.addColorStop(0, phase2 ? '#fb7185' : '#d8b4fe');
  abdomen.addColorStop(0.5, phase2 ? '#9f1239' : '#7e22ce');
  abdomen.addColorStop(1, '#2e1065');
  ctx.fillStyle = abdomen;
  ctx.strokeStyle = '#1e0b3a';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.ellipse(-28, 0, 38, 32 + Math.sin(t * 3) * 1.5, 0, 0, TAU);
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = phase2 ? 'rgba(254, 205, 211, 0.5)' : 'rgba(216, 180, 254, 0.5)';
  ctx.lineWidth = 1.6;
  for (let r = 0; r < 3; r++) {
    ctx.beginPath();
    ctx.ellipse(-28, 0, 12 + r * 8, 10 + r * 7, 0, 0, TAU);
    ctx.stroke();
  }
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU;
    ctx.beginPath();
    ctx.moveTo(-28 + Math.cos(a) * 8, Math.sin(a) * 7);
    ctx.lineTo(-28 + Math.cos(a) * 34, Math.sin(a) * 28);
    ctx.stroke();
  }

  // Головогрудь
  const thorax = ctx.createRadialGradient(12, -4, 3, 14, 0, 28);
  thorax.addColorStop(0, phase2 ? '#fda4af' : '#e9d5ff');
  thorax.addColorStop(0.55, phase2 ? '#be123c' : '#9333ea');
  thorax.addColorStop(1, '#3b0764');
  ctx.fillStyle = thorax;
  ctx.strokeStyle = '#1e0b3a';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.ellipse(16, 0, 27, 24, 0, 0, TAU);
  ctx.fill();
  ctx.stroke();

  // Коронованные мандибулы
  ctx.fillStyle = '#f5d0fe';
  ctx.strokeStyle = '#3b0764';
  ctx.lineWidth = 2;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(30, side * 8);
    ctx.quadraticCurveTo(58 + wind * 6, side * 16, 62 + wind * 8, side * 4);
    ctx.quadraticCurveTo(46, side * 10, 34, side * 15);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // Множество глаз
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 6; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const row = Math.floor(i / 2);
    const ex = 27 - row * 8;
    const ey = side * (5 + row * 4);
    glowCircle(ctx, ex, ey, 8, accent, 0.8);
    ctx.fillStyle = '#fff1f2';
    ctx.beginPath();
    ctx.arc(ex, ey, 2.1, 0, TAU);
    ctx.fill();
  }
  ctx.restore();

  // Паутина вокруг при замахе
  if (wind) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = `rgba(${accent}, 0.45)`;
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 10]);
    ctx.lineDashOffset = -t * 60;
    ctx.beginPath();
    ctx.arc(0, 0, (b.def?.webLength || 520) * 0.35, 0, TAU);
    ctx.stroke();
    ctx.restore();
  }

  ctx.restore();
}
