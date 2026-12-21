// Визуальные эффекты мира: частицы, всплывающие числа, взмахи, кольца,
// телеграфы атак боссов, тряска экрана и вспышки.

import { GAME } from '../game/config.js';
import { TAU, rand, clamp, easeOutCubic, lerp } from '../core/utils.js';

export class Effects {
  constructor() {
    this.reset();
  }

  reset() {
    this.particles = [];
    this.texts = [];
    this.slashes = [];
    this.rings = [];
    this.telegraphs = [];
    this.shakeMag = 0;
    this.flashColor = '255, 60, 60';
    this.flashAlpha = 0;
    this.flashDecay = 4;
    this.time = 0;
  }

  // ---------------------------------------------------------------- частицы
  addParticle(p) {
    if (this.particles.length >= GAME.maxParticles) return;
    this.particles.push(p);
  }

  burst(x, y, opts = {}) {
    const {
      count = 8,
      colors = ['#ffd166', '#fff3c4'],
      speed = [50, 190],
      life = [0.25, 0.6],
      size = [2, 5],
      type = 'spark',
      drag = 3.2,
      angle = null,
      spread = TAU,
      gravity = 0,
    } = opts;

    for (let i = 0; i < count; i++) {
      const a = angle === null ? rand(TAU) : angle + rand(-spread / 2, spread / 2);
      const sp = rand(speed[0], speed[1]);
      const maxLife = rand(life[0], life[1]);
      this.addParticle({
        type,
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        life: maxLife,
        maxLife,
        size: rand(size[0], size[1]),
        color: colors[Math.floor(Math.random() * colors.length)],
        drag,
        gravity,
      });
    }
  }

  ring(x, y, opts = {}) {
    const {
      startRadius = 8,
      endRadius = 80,
      life = 0.45,
      width = 4,
      color = '255, 220, 140',
      ease = true,
    } = opts;
    this.rings.push({
      x,
      y,
      startRadius,
      endRadius,
      life,
      maxLife: life,
      width,
      color,
      ease,
    });
  }

  text(x, y, str, opts = {}) {
    const { color = '#ffffff', size = 17, life = 0.75, bold = true, drift = 46, crit = false } = opts;
    this.texts.push({
      x: x + rand(-9, 9),
      y,
      vy: -drift,
      str: String(str),
      color,
      size,
      life,
      maxLife: life,
      bold,
      crit,
    });
  }

  slash(s) {
    this.slashes.push({
      life: 0.24,
      maxLife: 0.24,
      follow: null,
      ...s,
    });
  }

  // Телеграф атаки. Если указан follow — координаты x,y считаются смещением
  // относительно сущности (босса), за которой телеграф следует.
  telegraph(t) {
    const maxLife = t.life ?? 1;
    this.telegraphs.push({
      shape: 'circle',
      x: 0,
      y: 0,
      radius: 100,
      color: '255, 90, 60',
      follow: null,
      ...t,
      life: maxLife,
      maxLife,
    });
  }

  shake(mag) {
    this.shakeMag = Math.min(28, Math.max(this.shakeMag, mag));
  }

  flash(colorRgb, alpha = 0.35, decay = 3.5) {
    this.flashColor = colorRgb;
    this.flashAlpha = Math.max(this.flashAlpha, alpha);
    this.flashDecay = decay;
  }

  getShakeOffset() {
    if (this.shakeMag <= 0.05) return { x: 0, y: 0 };
    const a = rand(TAU);
    const m = this.shakeMag * (0.65 + Math.random() * 0.35);
    return { x: Math.cos(a) * m, y: Math.sin(a) * m };
  }

  // ---------------------------------------------------------------- обновление
  update(dt) {
    this.time += dt;

    // Частицы
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      const d = Math.exp(-p.drag * dt);
      p.vx *= d;
      p.vy *= d;
      p.vy += (p.gravity || 0) * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }

    // Всплывающие числа
    for (let i = this.texts.length - 1; i >= 0; i--) {
      const t = this.texts[i];
      t.life -= dt;
      if (t.life <= 0) {
        this.texts.splice(i, 1);
        continue;
      }
      t.y += t.vy * dt;
      t.vy *= Math.exp(-2.2 * dt);
    }

    // Взмахи
    for (let i = this.slashes.length - 1; i >= 0; i--) {
      const s = this.slashes[i];
      s.life -= dt;
      if (s.life <= 0) this.slashes.splice(i, 1);
    }

    // Кольца
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.life -= dt;
      if (r.life <= 0) this.rings.splice(i, 1);
    }

    // Телеграфы
    for (let i = this.telegraphs.length - 1; i >= 0; i--) {
      const t = this.telegraphs[i];
      t.life -= dt;
      if (t.life <= 0) this.telegraphs.splice(i, 1);
    }

    // Тряска и вспышка
    this.shakeMag = Math.max(0, this.shakeMag - (this.shakeMag * 7 + 6) * dt);
    if (this.flashAlpha > 0) {
      this.flashAlpha = Math.max(0, this.flashAlpha - this.flashDecay * dt * (0.4 + this.flashAlpha));
    }
  }

  // ---------------------------------------------------------------- отрисовка (мир)
  drawTelegraphs(ctx) {
    for (const t of this.telegraphs) {
      const ox = t.follow ? t.follow.x : 0;
      const oy = t.follow ? t.follow.y : 0;
      const x = t.x + ox;
      const y = t.y + oy;
      const k = clamp(1 - t.life / t.maxLife, 0, 1); // 0 — начало, 1 — момент удара
      const alpha = 0.1 + k * 0.3;
      const rgb = t.color;

      ctx.save();
      if (t.shape === 'circle') {
        // Внешний контур
        ctx.strokeStyle = `rgba(${rgb}, ${0.45 + k * 0.5})`;
        ctx.lineWidth = 3;
        ctx.setLineDash([12, 9]);
        ctx.lineDashOffset = -this.time * 40;
        ctx.beginPath();
        ctx.arc(x, y, t.radius, 0, TAU);
        ctx.stroke();
        ctx.setLineDash([]);

        // Заливка, растущая к моменту удара
        const g = ctx.createRadialGradient(x, y, 0, x, y, t.radius);
        g.addColorStop(0, `rgba(${rgb}, ${alpha * 0.55})`);
        g.addColorStop(0.75, `rgba(${rgb}, ${alpha})`);
        g.addColorStop(1, `rgba(${rgb}, ${alpha * 1.5})`);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(x, y, t.radius * (0.22 + 0.78 * k), 0, TAU);
        ctx.fill();

        // Внутреннее кольцо-таймер
        ctx.strokeStyle = `rgba(255, 240, 220, ${0.35 + k * 0.55})`;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(x, y, Math.max(2, t.radius * (0.22 + 0.78 * k)), 0, TAU);
        ctx.stroke();
      } else if (t.shape === 'lane') {
        const len = t.length;
        const w = t.width;
        ctx.translate(x, y);
        ctx.rotate(t.angle);
        // Заготовка полосы
        const grd = ctx.createLinearGradient(0, 0, len, 0);
        grd.addColorStop(0, `rgba(${rgb}, ${alpha * 0.5})`);
        grd.addColorStop(1, `rgba(${rgb}, ${alpha * 1.25})`);
        ctx.fillStyle = grd;
        this.roundRectPath(ctx, 0, -w / 2, len, w, w * 0.3);
        ctx.fill();

        // Заполнение по мере готовности
        ctx.fillStyle = `rgba(${rgb}, ${0.12 + k * 0.3})`;
        this.roundRectPath(ctx, 0, -w / 2, len * k, w, w * 0.3);
        ctx.fill();

        // Контур и «шевроны»
        ctx.strokeStyle = `rgba(255, 235, 215, ${0.35 + k * 0.55})`;
        ctx.lineWidth = 2.5;
        this.roundRectPath(ctx, 0, -w / 2, len, w, w * 0.3);
        ctx.stroke();

        ctx.strokeStyle = `rgba(255, 240, 220, ${0.25 + k * 0.5})`;
        ctx.lineWidth = 3;
        const n = 5;
        for (let i = 0; i < n; i++) {
          const cxp = len * (0.2 + (i / n) * 0.78) - ((this.time * 160) % (len / n));
          if (cxp < 10 || cxp > len - 10) continue;
          ctx.beginPath();
          ctx.moveTo(cxp - 10, -w * 0.3);
          ctx.lineTo(cxp + 4, 0);
          ctx.lineTo(cxp - 10, w * 0.3);
          ctx.stroke();
        }
      } else if (t.shape === 'radial') {
        const count = t.count || 12;
        const r = t.radius;
        ctx.translate(x, y);
        ctx.rotate((t.offset || 0) + this.time * 0.6);
        const grad = ctx.createRadialGradient(0, 0, 20, 0, 0, r);
        grad.addColorStop(0, `rgba(${rgb}, ${0.03 + k * 0.12})`);
        grad.addColorStop(1, `rgba(${rgb}, ${0.0})`);
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = `rgba(${rgb}, ${0.35 + k * 0.5})`;
        ctx.lineWidth = 2 + k * 3;
        ctx.setLineDash([10, 14]);
        for (let i = 0; i < count; i++) {
          ctx.save();
          ctx.rotate((i / count) * TAU);
          ctx.beginPath();
          ctx.moveTo(30, 0);
          ctx.lineTo(r * (0.4 + 0.6 * k), 0);
          ctx.stroke();
          ctx.restore();
        }
        ctx.setLineDash([]);
      } else if (t.shape === 'ring') {
        ctx.strokeStyle = `rgba(${rgb}, ${0.3 + k * 0.6})`;
        ctx.lineWidth = t.width || 10;
        ctx.beginPath();
        ctx.arc(x, y, t.radius, 0, TAU);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  roundRectPath(ctx, x, y, w, h, r) {
    const rr = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.lineTo(x + w - rr, y);
    ctx.arcTo(x + w, y, x + w, y + rr, rr);
    ctx.lineTo(x + w, y + h - rr);
    ctx.arcTo(x + w, y + h, x + w - rr, y + h, rr);
    ctx.lineTo(x + rr, y + h);
    ctx.arcTo(x, y + h, x, y + h - rr, rr);
    ctx.lineTo(x, y + rr);
    ctx.arcTo(x, y, x + rr, y, rr);
    ctx.closePath();
  }

  drawSlashes(ctx) {
    for (const s of this.slashes) {
      const p = 1 - s.life / s.maxLife; // 0 → 1
      const alpha = (1 - p) * (1 - p);
      const cx = s.follow ? s.follow.x : 0;
      const cy = s.follow ? s.follow.y : 0;
      const x = s.x + cx;
      const y = s.y + cy;
      const radius = s.range * (0.92 + p * 0.12);
      const inner = radius * 0.42;
      const arc = s.arc;
      const a0 = s.angle - arc / 2;
      const a1 = s.angle + arc / 2;
      const rgb = s.rgb || '255, 230, 160';

      ctx.save();
      ctx.translate(x, y);

      // Основное полупрозрачное полотно взмаха
      const g = ctx.createRadialGradient(0, 0, inner, 0, 0, radius);
      g.addColorStop(0, `rgba(${rgb}, 0)`);
      g.addColorStop(0.55, `rgba(${rgb}, ${0.28 * alpha})`);
      g.addColorStop(0.9, `rgba(255, 255, 255, ${0.6 * alpha})`);
      g.addColorStop(1, `rgba(${rgb}, 0)`);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, radius, a0, a1);
      ctx.arc(0, 0, inner, a1, a0, true);
      ctx.closePath();
      ctx.fill();

      // Яркий передний край
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = `rgba(255, 250, 235, ${0.85 * alpha})`;
      ctx.lineWidth = 5 + (1 - p) * 5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(0, 0, radius * 0.96, a0 + arc * 0.08, a1 - arc * 0.08);
      ctx.stroke();

      // Внешнее тонкое свечение
      ctx.strokeStyle = `rgba(${rgb}, ${0.5 * alpha})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, radius * 0.82, a0, a1);
      ctx.stroke();
      ctx.restore();
    }
  }

  drawWorld(ctx) {
    // Кольца (аддитивно)
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const r of this.rings) {
      const p = 1 - r.life / r.maxLife;
      const eased = r.ease ? easeOutCubic(p) : p;
      const radius = lerp(r.startRadius, r.endRadius, eased);
      const alpha = (1 - p) * (1 - p);
      ctx.strokeStyle = `rgba(${r.color}, ${alpha})`;
      ctx.lineWidth = r.width * (1 - p * 0.6);
      ctx.beginPath();
      ctx.arc(r.x, r.y, Math.max(0.5, radius), 0, TAU);
      ctx.stroke();
    }
    this.drawSlashes(ctx);

    // Аддитивные частицы
    for (const p of this.particles) {
      if (p.type === 'smoke') continue;
      const t = clamp(p.life / p.maxLife, 0, 1);
      const alpha = p.type === 'ember' ? t * 0.8 : t;
      ctx.globalAlpha = alpha;
      if (p.type === 'spark') {
        // Короткий штрих по направлению движения
        ctx.strokeStyle = p.color;
        ctx.lineWidth = Math.max(1, p.size * (0.4 + t * 0.6));
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - p.vx * 0.035, p.y - p.vy * 0.035);
        ctx.stroke();
      } else {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, Math.max(0.4, p.size * (0.5 + t * 0.5)), 0, TAU);
        ctx.fill();
      }
    }
    ctx.restore();

    // Дым/тёмные частицы
    ctx.save();
    for (const p of this.particles) {
      if (p.type !== 'smoke') continue;
      const t = clamp(p.life / p.maxLife, 0, 1);
      ctx.globalAlpha = t * 0.35;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (1.8 - t * 0.8), 0, TAU);
      ctx.fill();
    }
    ctx.restore();

    // Всплывающие числа и надписи
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const t of this.texts) {
      const k = t.life / t.maxLife;
      const alpha = Math.min(1, k * 2.6);
      const pop = 1 + (1 - Math.min(1, (1 - k) * 5)) * 0.35;
      ctx.globalAlpha = alpha;
      ctx.font = `${t.bold ? '800' : '600'} ${Math.round(t.size * pop)}px "Segoe UI", "Rubik", system-ui, sans-serif`;
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(8, 6, 14, 0.85)';
      ctx.strokeText(t.str, t.x, t.y);
      ctx.fillStyle = t.color;
      ctx.fillText(t.str, t.x, t.y);
    }
    ctx.restore();
  }
}
