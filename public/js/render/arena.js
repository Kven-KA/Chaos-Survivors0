// Арена: процедурная отрисовка фона (запекается один раз в offscreen-canvas).
// Никаких внешних изображений — только Canvas 2D.

import { WORLD, BOUNDS } from '../game/config.js';
import { makeRng, TAU, lerp, clamp } from '../core/utils.js';

let cached = null;

export const TORCHES = [
  { x: 50, y: 50 },
  { x: WORLD.w - 50, y: 50 },
  { x: 50, y: WORLD.h - 50 },
  { x: WORLD.w - 50, y: WORLD.h - 50 },
  { x: WORLD.w / 2, y: 46 },
  { x: WORLD.w / 2, y: WORLD.h - 46 },
  { x: 46, y: WORLD.h / 2 },
  { x: WORLD.w - 46, y: WORLD.h / 2 },
];

export function getArenaBackground() {
  if (typeof document === 'undefined') return null;
  if (!cached) cached = bakeArena();
  return cached;
}

function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function bakeArena() {
  const W = WORLD.w;
  const H = WORLD.h;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  const rng = makeRng(20261221);

  // ------------------------------------------------------------------ фон
  const bg = ctx.createRadialGradient(W / 2, H / 2, 80, W / 2, H / 2, W * 0.72);
  bg.addColorStop(0, '#1d1830');
  bg.addColorStop(0.45, '#141122');
  bg.addColorStop(1, '#090810');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // ------------------------------------------------------------------ плиты пола
  const tile = 74;
  ctx.fillStyle = '#0a0812';
  ctx.fillRect(0, 0, W, H);

  for (let gy = -1; gy * tile < H + tile; gy++) {
    for (let gx = -1; gx * tile < W + tile; gx++) {
      const jx = (rng() - 0.5) * 6;
      const jy = (rng() - 0.5) * 6;
      const x = gx * tile + jx;
      const y = gy * tile + jy;
      const w = tile - 4 + (rng() - 0.5) * 4;
      const h = tile - 4 + (rng() - 0.5) * 4;
      const light = 8.5 + rng() * 5.5;
      const hue = 252 + rng() * 26;
      const sat = 14 + rng() * 14;

      // Дальше от центра — темнее.
      const dCenter = Math.hypot(x + w / 2 - W / 2, y + h / 2 - H / 2) / (W * 0.55);
      const dim = clamp(1.12 - dCenter * 0.45, 0.55, 1.1);

      roundRect(ctx, x, y, w, h, 5 + rng() * 4);
      ctx.fillStyle = `hsl(${hue}, ${sat}%, ${(light * dim).toFixed(1)}%)`;
      ctx.fill();

      // Верхний светлый кант и нижняя тень
      ctx.strokeStyle = `hsla(${hue}, 30%, ${(light * dim + 9).toFixed(1)}%, 0.55)`;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(x + 6, y + 2.5);
      ctx.lineTo(x + w - 8, y + 2.5);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(0,0,0,0.45)';
      ctx.beginPath();
      ctx.moveTo(x + 5, y + h - 2);
      ctx.lineTo(x + w - 5, y + h - 2);
      ctx.stroke();

      // Трещины на некоторых плитах
      if (rng() < 0.2) {
        ctx.strokeStyle = 'rgba(3, 2, 8, 0.65)';
        ctx.lineWidth = 1 + rng();
        ctx.beginPath();
        let px = x + 8 + rng() * (w - 16);
        let py = y + 6 + rng() * (h - 12);
        ctx.moveTo(px, py);
        const segs = 2 + Math.floor(rng() * 3);
        for (let s = 0; s < segs; s++) {
          px += (rng() - 0.5) * 30;
          py += 8 + rng() * 16;
          ctx.lineTo(px, py);
        }
        ctx.stroke();
      }
      // Редкие мшистые/светящиеся прожилки
      if (rng() < 0.045) {
        const fx = x + 10 + rng() * (w - 20);
        const fy = y + 10 + rng() * (h - 20);
        const gr = ctx.createRadialGradient(fx, fy, 1, fx, fy, 26);
        gr.addColorStop(0, 'rgba(94, 234, 212, 0.35)');
        gr.addColorStop(1, 'rgba(94, 234, 212, 0)');
        ctx.fillStyle = gr;
        ctx.beginPath();
        ctx.arc(fx, fy, 26, 0, TAU);
        ctx.fill();
      }
    }
  }

  // ------------------------------------------------------------------ центральный ритуальный круг
  const cx = W / 2;
  const cy = H / 2;
  ctx.save();
  ctx.translate(cx, cy);

  // Мягкое свечение под кругом
  const glow = ctx.createRadialGradient(0, 0, 40, 0, 0, 380);
  glow.addColorStop(0, 'rgba(139, 92, 246, 0.16)');
  glow.addColorStop(0.55, 'rgba(76, 29, 149, 0.10)');
  glow.addColorStop(1, 'rgba(76, 29, 149, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, 0, 380, 0, TAU);
  ctx.fill();

  // Концентрические кольца
  const rings = [
    { r: 318, w: 5, a: 0.42, c: '139, 92, 246' },
    { r: 296, w: 1.5, a: 0.5, c: '196, 181, 253' },
    { r: 236, w: 2, a: 0.35, c: '94, 234, 212' },
    { r: 150, w: 3, a: 0.4, c: '139, 92, 246' },
    { r: 66, w: 2, a: 0.45, c: '251, 191, 36' },
  ];
  for (const r of rings) {
    ctx.strokeStyle = `rgba(${r.c}, ${r.a})`;
    ctx.lineWidth = r.w;
    ctx.beginPath();
    ctx.arc(0, 0, r.r, 0, TAU);
    ctx.stroke();
  }

  // Зубчатые деления
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * TAU;
    const long = i % 4 === 0;
    const r1 = long ? 300 : 306;
    const r2 = 318;
    ctx.strokeStyle = `rgba(167, 139, 250, ${long ? 0.55 : 0.28})`;
    ctx.lineWidth = long ? 3 : 1.5;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * r1, Math.sin(a) * r1);
    ctx.lineTo(Math.cos(a) * r2, Math.sin(a) * r2);
    ctx.stroke();
  }

  // Звезда из двух квадратов
  for (let k = 0; k < 2; k++) {
    ctx.save();
    ctx.rotate((Math.PI / 4) * k + Math.PI / 4);
    ctx.strokeStyle = k === 0 ? 'rgba(167, 139, 250, 0.34)' : 'rgba(94, 234, 212, 0.26)';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(-166, -166, 332, 332);
    ctx.restore();
  }

  // Руны по внешнему кольцу
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * TAU;
    const rr = 266;
    ctx.save();
    ctx.translate(Math.cos(a) * rr, Math.sin(a) * rr);
    ctx.rotate(a + Math.PI / 2);
    const seed = Math.floor(rng() * 1000);
    const c = i % 3 === 0 ? 'rgba(94, 234, 212, 0.6)' : 'rgba(196, 181, 253, 0.55)';
    ctx.strokeStyle = c;
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    const s = 9;
    const mode = seed % 6;
    if (mode === 0) {
      ctx.moveTo(-s, -s);
      ctx.lineTo(0, s);
      ctx.lineTo(s, -s);
      ctx.moveTo(0, s);
      ctx.lineTo(0, s + 5);
    } else if (mode === 1) {
      ctx.moveTo(-s, 0);
      ctx.lineTo(s, 0);
      ctx.moveTo(0, -s);
      ctx.lineTo(0, s);
      ctx.moveTo(-s * 0.6, s);
      ctx.lineTo(s * 0.6, s);
    } else if (mode === 2) {
      ctx.moveTo(-s, s);
      ctx.lineTo(-s, -s);
      ctx.lineTo(s, 0);
      ctx.lineTo(-s, s);
    } else if (mode === 3) {
      ctx.moveTo(-s, -s);
      ctx.lineTo(s, s);
      ctx.moveTo(s, -s);
      ctx.lineTo(-s, s);
      ctx.moveTo(0, -s - 3);
      ctx.lineTo(0, -s);
    } else if (mode === 4) {
      ctx.moveTo(0, -s);
      ctx.lineTo(-s, 0);
      ctx.lineTo(0, s);
      ctx.lineTo(s, 0);
      ctx.closePath();
      ctx.moveTo(0, -s);
      ctx.lineTo(0, s);
    } else {
      ctx.moveTo(-s, -s * 0.5);
      ctx.quadraticCurveTo(0, -s * 1.6, s, -s * 0.5);
      ctx.moveTo(-s, s * 0.5);
      ctx.lineTo(s, s * 0.5);
    }
    ctx.stroke();
    ctx.restore();
  }

  // Центральный вихрь
  ctx.save();
  ctx.rotate(0.35);
  for (let arm = 0; arm < 3; arm++) {
    ctx.rotate(TAU / 3);
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.3)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (let t = 0; t <= 1; t += 0.05) {
      const rr = lerp(18, 140, t);
      const ang = t * 2.4;
      const px = Math.cos(ang) * rr;
      const py = Math.sin(ang) * rr;
      if (t === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
  }
  ctx.restore();
  ctx.restore();

  // ------------------------------------------------------------------ трещины и разломы
  // Магические разломы с бирюзово-фиолетовым свечением
  const fissures = [
    { x: 360, y: 980, len: 190, a: -0.5 },
    { x: 1460, y: 330, len: 210, a: 0.7 },
    { x: 1430, y: 1040, len: 170, a: -2.2 },
    { x: 330, y: 430, len: 160, a: 1.1 },
    { x: 980, y: 190, len: 150, a: 2.8 },
    { x: 760, y: 1170, len: 180, a: -1.0 },
  ];
  for (const f of fissures) {
    const pts = [];
    let px = f.x;
    let py = f.y;
    let ang = f.a;
    pts.push([px, py]);
    const steps = 7;
    for (let i = 0; i < steps; i++) {
      ang += (rng() - 0.5) * 0.9;
      px += Math.cos(ang) * (f.len / steps);
      py += Math.sin(ang) * (f.len / steps);
      pts.push([px, py]);
    }
    // Свечение
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.shadowColor = 'rgba(94, 234, 212, 0.8)';
    ctx.shadowBlur = 22;
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
    ctx.stroke();
    ctx.shadowBlur = 8;
    ctx.strokeStyle = 'rgba(196, 240, 255, 0.7)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.restore();

    // Ответвления
    for (let i = 1; i < pts.length - 1; i++) {
      if (rng() < 0.55) {
        const [bx, by] = pts[i];
        const ba = rng() * TAU;
        const bl = 18 + rng() * 34;
        ctx.strokeStyle = 'rgba(5, 4, 10, 0.7)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(bx, by);
        ctx.lineTo(bx + Math.cos(ba) * bl, by + Math.sin(ba) * bl);
        ctx.stroke();
      }
    }
  }

  // Обычные тёмные трещины по полу
  for (let i = 0; i < 26; i++) {
    let px = 110 + rng() * (W - 220);
    let py = 110 + rng() * (H - 220);
    let ang = rng() * TAU;
    ctx.strokeStyle = `rgba(2, 2, 6, ${0.35 + rng() * 0.3})`;
    ctx.lineWidth = 1.5 + rng() * 1.5;
    ctx.beginPath();
    ctx.moveTo(px, py);
    for (let s = 0; s < 4; s++) {
      ang += (rng() - 0.5) * 1.2;
      px += Math.cos(ang) * (16 + rng() * 26);
      py += Math.sin(ang) * (16 + rng() * 26);
      ctx.lineTo(px, py);
    }
    ctx.stroke();
  }

  // ------------------------------------------------------------------ пятна крови и пепел
  for (let i = 0; i < 16; i++) {
    const x = 140 + rng() * (W - 280);
    const y = 140 + rng() * (H - 280);
    const r = 18 + rng() * 42;
    const g = ctx.createRadialGradient(x, y, 2, x, y, r);
    g.addColorStop(0, `rgba(70, 12, 20, ${0.34 + rng() * 0.2})`);
    g.addColorStop(0.7, 'rgba(45, 8, 14, 0.18)');
    g.addColorStop(1, 'rgba(45, 8, 14, 0)');
    ctx.fillStyle = g;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(1, 0.65 + rng() * 0.4);
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  // Кости и черепа
  for (let i = 0; i < 12; i++) {
    const x = BOUNDS.minX + 50 + rng() * (W - 2 * BOUNDS.minX - 100);
    const y = BOUNDS.minY + 50 + rng() * (H - 2 * BOUNDS.minY - 100);
    if (Math.hypot(x - cx, y - cy) < 210) continue;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rng() * TAU);
    ctx.globalAlpha = 0.42 + rng() * 0.25;
    ctx.fillStyle = '#8e8776';
    // Череп
    ctx.beginPath();
    ctx.ellipse(0, 0, 10, 8.5, 0, 0, TAU);
    ctx.fill();
    ctx.fillRect(-5.5, 4, 11, 6);
    ctx.fillStyle = '#0c0a10';
    ctx.beginPath();
    ctx.arc(-3.6, -0.6, 2.2, 0, TAU);
    ctx.arc(3.6, -0.6, 2.2, 0, TAU);
    ctx.fill();
    // Пара костей рядом
    if (rng() < 0.7) {
      ctx.rotate(0.9);
      ctx.fillRect(14, 8, 22, 3);
      ctx.beginPath();
      ctx.arc(14, 8, 2.6, 0, TAU);
      ctx.arc(14, 11, 2.6, 0, TAU);
      ctx.arc(36, 8, 2.6, 0, TAU);
      ctx.arc(36, 11, 2.6, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  // ------------------------------------------------------------------ стены по периметру
  // Внешняя тьма
  ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
  ctx.fillRect(0, 0, W, 26);
  ctx.fillRect(0, H - 26, W, 26);
  ctx.fillRect(0, 0, 26, H);
  ctx.fillRect(W - 26, 0, 26, H);

  // Стена: кирпичи по периметру (игровая зона начинается с BOUNDS.pad = 78)
  const wallOuter = 24;
  const wallInner = BOUNDS.minX - 2; // 76
  const drawBricks = (x0, y0, length, horizontal, flip) => {
    const bw = 62;
    const bh = wallInner - wallOuter;
    let pos = 0;
    let row = 0;
    while (pos < length) {
      const len = Math.min(bw, length - pos);
      let bx, by, w, h;
      if (horizontal) {
        bx = x0 + pos;
        by = flip ? H - wallInner : wallOuter;
        w = len - 3;
        h = bh;
      } else {
        bx = flip ? W - wallInner : wallOuter;
        by = y0 + pos;
        w = bh;
        h = len - 3;
      }
      const l = 11 + rng() * 5;
      roundRect(ctx, bx, by, w, h, 4);
      ctx.fillStyle = `hsl(${250 + rng() * 20}, ${12 + rng() * 8}%, ${l}%)`;
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.5)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      // Верхний блик
      ctx.strokeStyle = `hsla(260, 30%, ${l + 12}%, 0.5)`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      if (horizontal) {
        ctx.moveTo(bx + 5, by + 4);
        ctx.lineTo(bx + w - 5, by + 4);
      } else {
        ctx.moveTo(bx + 4, by + 5);
        ctx.lineTo(bx + 4, by + h - 5);
      }
      ctx.stroke();

      pos += bw + (row % 2) * 14;
      row++;
    }
  };
  drawBricks(wallInner, 0, W - 2 * wallInner, true, false);
  drawBricks(wallInner, 0, W - 2 * wallInner, true, true);
  drawBricks(0, wallInner, H - 2 * wallInner, false, false);
  drawBricks(0, wallInner, H - 2 * wallInner, false, true);

  // Внутренняя кромка стены (бордюр)
  ctx.strokeStyle = 'rgba(167, 139, 250, 0.28)';
  ctx.lineWidth = 3;
  roundRect(ctx, wallInner - 1, wallInner - 1, W - 2 * wallInner + 2, H - 2 * wallInner + 2, 10);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.65)';
  ctx.lineWidth = 8;
  roundRect(ctx, wallInner + 3, wallInner + 3, W - 2 * wallInner - 6, H - 2 * wallInner - 6, 10);
  ctx.stroke();

  // Угловые колонны
  const corners = [
    [wallInner + 16, wallInner + 16],
    [W - wallInner - 16, wallInner + 16],
    [wallInner + 16, H - wallInner - 16],
    [W - wallInner - 16, H - wallInner - 16],
  ];
  for (const [x, y] of corners) {
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.beginPath();
    ctx.ellipse(x + 8, y + 14, 54, 48, 0, 0, TAU);
    ctx.fill();
    const cg = ctx.createRadialGradient(x - 14, y - 16, 4, x, y, 52);
    cg.addColorStop(0, '#3a3352');
    cg.addColorStop(0.6, '#211c31');
    cg.addColorStop(1, '#0e0b17');
    ctx.fillStyle = cg;
    ctx.beginPath();
    ctx.arc(x, y, 46, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = 'rgba(167, 139, 250, 0.4)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(x, y, 36, 0, TAU);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.35)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, 20, 0, TAU);
    ctx.stroke();
  }

  // Чаши с огнём (сами языки пламени рисуются динамически в рендерере)
  for (const t of TORCHES) {
    const g = ctx.createRadialGradient(t.x, t.y, 2, t.x, t.y, 36);
    g.addColorStop(0, 'rgba(255, 196, 92, 0.55)');
    g.addColorStop(0.5, 'rgba(255, 120, 40, 0.2)');
    g.addColorStop(1, 'rgba(255, 100, 30, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(t.x, t.y, 36, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#1a1524';
    ctx.beginPath();
    ctx.arc(t.x, t.y, 13, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = '#4d4166';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(t.x, t.y, 13, 0, TAU);
    ctx.stroke();
  }

  // Виньетка по краям
  const vg = ctx.createRadialGradient(cx, cy, Math.min(W, H) * 0.32, cx, cy, W * 0.68);
  vg.addColorStop(0, 'rgba(0,0,0,0)');
  vg.addColorStop(1, 'rgba(0,0,0,0.5)');
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, W, H);

  return canvas;
}
