// Рендерер: камера, фон арены, динамическое пламя, сущности, снаряды и
// экранные оверлеи (виньетка, красная пульсация при низком здоровье).

import { WORLD, MAGE } from '../game/config.js';
import { TAU, clamp } from '../core/utils.js';
import { getArenaBackground, TORCHES } from './arena.js';
import {
  drawHero,
  drawGhoul,
  drawWraith,
  drawRunner,
  drawBrute,
  drawCaster,
  drawSupportEnemy,
  drawElite,
  drawButcher,
  drawWeaver,
  drawChaosLord,
  drawArrow,
  drawEnemyOrb,
  drawXpOrb,
} from './sprites.js';

export class Renderer {
  constructor(game, canvas) {
    this.game = game;
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.cssW = 1280;
    this.cssH = 720;
    this.dpr = 1;
    this.bg = null;
    this.time = 0;

    this.resize();
    window.addEventListener('resize', () => this.resize());
    window.addEventListener('orientationchange', () => setTimeout(() => this.resize(), 120));
    if (typeof ResizeObserver !== 'undefined') {
      new ResizeObserver(() => this.resize()).observe(canvas);
    }
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    const cssW = Math.max(240, Math.round(rect.width || window.innerWidth || 1280));
    const cssH = Math.max(240, Math.round(rect.height || window.innerHeight || 720));
    const dpr = clamp(window.devicePixelRatio || 1, 1, 2);
    const bw = Math.round(cssW * dpr);
    const bh = Math.round(cssH * dpr);
    if (this.canvas.width !== bw || this.canvas.height !== bh) {
      this.canvas.width = bw;
      this.canvas.height = bh;
    }
    this.cssW = cssW;
    this.cssH = cssH;
    this.dpr = dpr;
    if (!this.bg) this.bg = getArenaBackground();
  }

  render() {
    const g = this.game;
    const ctx = this.ctx;
    const cam = g.camera;
    const state = g.state;
    const inMenu = state === 'menu' || state === 'classSelect' || state === 'mageSpec';
    const time = inMenu ? g.menuTime : g.time;
    const shakeOn = state === 'playing' || state === 'defeat' || state === 'victory';
    const shake = shakeOn ? g.effects.getShakeOffset() : { x: 0, y: 0 };

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.fillStyle = '#05040a';
    ctx.fillRect(0, 0, this.cssW, this.cssH);

    ctx.save();
    ctx.translate(this.cssW / 2 + shake.x, this.cssH / 2 + shake.y);
    ctx.scale(cam.zoom, cam.zoom);
    ctx.translate(-cam.x, -cam.y);

    const viewW = this.cssW / cam.zoom;
    const viewH = this.cssH / cam.zoom;
    const view = {
      x0: cam.x - viewW / 2,
      y0: cam.y - viewH / 2,
      x1: cam.x + viewW / 2,
      y1: cam.y + viewH / 2,
    };

    // Фон арены
    if (this.bg) {
      ctx.drawImage(this.bg, 0, 0);
    } else {
      ctx.fillStyle = '#141122';
      ctx.fillRect(0, 0, WORLD.w, WORLD.h);
    }

    this.drawTorches(ctx, time, view);

    if (g.player && !inMenu) {
      this.drawWorld(ctx, g, time, view);
    } else {
      // В меню — только атмосферные искры.
      g.effects.drawWorld(ctx);
    }

    ctx.restore();

    this.drawScreenOverlay(ctx, g, state);
  }

  drawTorches(ctx, time, view) {
    ctx.save();
    for (let i = 0; i < TORCHES.length; i++) {
      const t = TORCHES[i];
      if (t.x < view.x0 - 180 || t.x > view.x1 + 180 || t.y < view.y0 - 180 || t.y > view.y1 + 180) continue;
      const flick = 0.78 + Math.sin(time * 9 + i * 1.7) * 0.14 + Math.sin(time * 23 + i * 2.3) * 0.08;
      const lean = Math.sin(time * 6 + i) * 2.4;
      const fx = t.x + lean;
      const fy = t.y - 10;

      // Тёплое свечение вокруг чаши
      ctx.globalCompositeOperation = 'lighter';
      const glowR = 130 * flick;
      const g = ctx.createRadialGradient(t.x, t.y - 4, 4, t.x, t.y - 4, glowR);
      g.addColorStop(0, `rgba(255, 170, 70, ${0.22 * flick})`);
      g.addColorStop(0.45, `rgba(255, 120, 40, ${0.1 * flick})`);
      g.addColorStop(1, 'rgba(255, 100, 30, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(t.x, t.y - 4, glowR, 0, TAU);
      ctx.fill();

      // Внешний язык пламени
      const h = 22 * flick;
      ctx.fillStyle = 'rgba(255, 110, 40, 0.85)';
      ctx.beginPath();
      ctx.moveTo(t.x - 7, t.y - 6);
      ctx.quadraticCurveTo(t.x - 9, t.y - 6 - h * 0.5, fx, fy - h);
      ctx.quadraticCurveTo(t.x + 9, t.y - 6 - h * 0.5, t.x + 7, t.y - 6);
      ctx.quadraticCurveTo(t.x, t.y - 2, t.x - 7, t.y - 6);
      ctx.fill();

      // Внутреннее яркое пламя
      ctx.fillStyle = 'rgba(255, 224, 140, 0.95)';
      ctx.beginPath();
      ctx.moveTo(t.x - 4, t.y - 7);
      ctx.quadraticCurveTo(t.x - 4, t.y - 7 - h * 0.35, fx * 0.6 + t.x * 0.4, t.y - 7 - h * 0.62);
      ctx.quadraticCurveTo(t.x + 4, t.y - 7 - h * 0.35, t.x + 4, t.y - 7);
      ctx.closePath();
      ctx.fill();

      // Искры над чашей
      for (let k = 0; k < 3; k++) {
        const ph = (time * (0.7 + k * 0.17) + i * 0.37 + k * 0.31) % 1;
        const sx = t.x + Math.sin(time * 5 + k * 2.1 + i) * (4 + ph * 12);
        const sy = t.y - 12 - ph * 46;
        ctx.fillStyle = `rgba(255, 190, 90, ${(1 - ph) * 0.75})`;
        ctx.beginPath();
        ctx.arc(sx, sy, 1.6 * (1 - ph * 0.5), 0, TAU);
        ctx.fill();
      }
      ctx.globalCompositeOperation = 'source-over';
    }
    ctx.restore();
  }

  drawShadow(ctx, x, y, rx, ry, alpha = 0.42) {
    ctx.save();
    ctx.fillStyle = `rgba(0, 0, 0, ${alpha})`;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  drawWorld(ctx, g, time, view) {
    const p = g.player;
    const inView = (x, y, margin = 90) => x > view.x0 - margin && x < view.x1 + margin && y > view.y0 - margin && y < view.y1 + margin;

    // 1. Телеграфы атак (под всеми сущностями)
    g.effects.drawTelegraphs(ctx);

    // 2. Кристаллы опыта
    for (const o of g.orbs) {
      if (inView(o.x, o.y, 40)) drawXpOrb(ctx, o, time);
    }

    // 3. Сущности, отсортированные по Y (глубина)
    const list = [];
    for (const e of g.enemies) {
      if (!e.dead && inView(e.x, e.y, 130)) list.push({ type: 'enemy', e, y: e.y });
    }
    if (p && inView(p.x, p.y, 100)) list.push({ type: 'player', y: p.y });
    for (const ally of g.allies || []) {
      if (!ally.dead && ally !== p && inView(ally.x, ally.y, 100)) {
        list.push({ type: 'ally', p: ally, y: ally.y });
      }
    }
    list.sort((a, b) => a.y - b.y);

    for (const item of list) {
      if (item.type === 'player') {
        this.drawPlayer(ctx, p, time);
      } else if (item.type === 'ally') {
        this.drawPlayer(ctx, item.p, time, true);
      } else {
        this.drawEnemy(ctx, item.e, time);
      }
    }

    // 3.5. Сферы мага (2.1): постоянный управляемый объект.
    for (const actor of [p, ...(g.allies || [])]) {
      if (!actor || actor.dead || !actor.sphere) continue;
      if (!inView(actor.sphere.x, actor.sphere.y, 140)) continue;
      this.drawMageSphere(ctx, actor, actor.sphere, time);
    }

    // 4. Снаряды
    for (const a of g.combat.arrows) {
      if (inView(a.x, a.y, 60)) drawArrow(ctx, a);
    }
    for (const o of g.combat.enemyOrbs) {
      if (inView(o.x, o.y, 60)) drawEnemyOrb(ctx, o, time);
    }

    // 5. Эффекты: взмахи, кольца, частицы, числа урона
    g.effects.drawWorld(ctx);
  }

  drawPlayer(ctx, p, time, isAlly = false) {
    const r = p.radius || 18;
    this.drawShadow(ctx, p.x, p.y + r * 0.72, r * 1.05, r * 0.42, 0.45);
    const classRgb = {
      archer: '94, 234, 212',
      swordsman: '251, 191, 36',
      mage: '192, 132, 252',
      guardian: '96, 165, 250',
      assassin: '244, 114, 182',
      support: '253, 230, 138',
    }[p.classId] || '94, 234, 212';
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const gr = ctx.createRadialGradient(p.x, p.y, 4, p.x, p.y, 46);
    gr.addColorStop(0, `rgba(${classRgb}, 0.12)`);
    gr.addColorStop(1, `rgba(${classRgb}, 0)`);
    ctx.fillStyle = gr;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 46, 0, TAU);
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.translate(p.x, p.y);
    // Мигание в кадрах неуязвимости
    if (p.iframes > 0 && p.iframes < 5 && !p.dead) {
      ctx.globalAlpha = 0.58 + 0.42 * Math.sin(time * 46);
    }
    if (isAlly) {
      ctx.globalAlpha *= 0.95;
    }
    drawHero(ctx, {
      classId: p.classId,
      facing: p.facing,
      time,
      moving: p.moving,
      movePhase: p.movePhase,
      attackTimer: p.attackTimer,
      slashProgress: p.getSlashProgress ? p.getSlashProgress() : -1,
      slashArc: p.slashArc,
      hurtFlash: p.hurtFlash || 0,
      iframes: p.iframes,
    });
    ctx.restore();

    // Полоска здоровья и имя союзника
    if (isAlly) {
      const label = p.name || p.className || 'Союзник';
      const barW = 44;
      const ratio = p.maxHp > 0 ? Math.max(0, Math.min(1, p.hp / p.maxHp)) : 0;
      ctx.save();
      ctx.fillStyle = 'rgba(8, 6, 16, 0.72)';
      ctx.fillRect(p.x - barW / 2 - 1, p.y - r - 24, barW + 2, 6);
      ctx.fillStyle = ratio > 0.35 ? '#4ade80' : '#f87171';
      ctx.fillRect(p.x - barW / 2, p.y - r - 23, barW * ratio, 4);
      ctx.font = '600 11px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(226, 232, 240, 0.92)';
      ctx.fillText(String(label).slice(0, 14), p.x, p.y - r - 28);
      ctx.restore();
    }
  }

  drawMageSphere(ctx, owner, sphere, time) {
    const spec = MAGE[owner.mageElement] || MAGE.neutral;
    const rgb = spec.rgb || '125, 211, 252';
    const emp = !!sphere.empowered;
    const radius = Math.max(6, Number.isFinite(sphere.radius) ? sphere.radius : MAGE.base.radius);
    const attackRadius = Math.max(radius + 4, Number.isFinite(sphere.attackRadius) ? sphere.attackRadius : MAGE.base.attackRadius);
    const pulse = Number.isFinite(sphere.pulseAnim) ? clamp(sphere.pulseAnim, 0, 1) : 0;
    const sx = sphere.x;
    const sy = sphere.y;

    ctx.save();

    // Граница дальности управления (тонкая, только для своего мага).
    if (owner === this.game.player && !owner.isGuestProxy) {
      const range = owner.getSphereRange ? owner.getSphereRange() : 430;
      ctx.strokeStyle = `rgba(${rgb}, 0.1)`;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([8, 10]);
      ctx.beginPath();
      ctx.arc(owner.x, owner.y, range, 0, TAU);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Радиус поражения вокруг сферы.
    ctx.globalCompositeOperation = 'lighter';
    const areaGlow = ctx.createRadialGradient(sx, sy, radius * 0.4, sx, sy, attackRadius);
    areaGlow.addColorStop(0, `rgba(${rgb}, ${emp ? 0.22 : 0.12})`);
    areaGlow.addColorStop(0.7, `rgba(${rgb}, ${emp ? 0.08 : 0.04})`);
    areaGlow.addColorStop(1, `rgba(${rgb}, 0)`);
    ctx.fillStyle = areaGlow;
    ctx.beginPath();
    ctx.arc(sx, sy, attackRadius, 0, TAU);
    ctx.fill();

    // Кольцо импульса.
    if (pulse > 0.01) {
      ctx.strokeStyle = `rgba(${rgb}, ${0.45 * pulse})`;
      ctx.lineWidth = 2 + pulse * 2;
      ctx.beginPath();
      ctx.arc(sx, sy, radius + (attackRadius - radius) * (1 - pulse), 0, TAU);
      ctx.stroke();
    }

    // Внешнее свечение сферы.
    const glowR = radius * (emp ? 2.1 : 1.7) + Math.sin(time * 4 + sx * 0.01) * 2;
    const glow = ctx.createRadialGradient(sx, sy, radius * 0.2, sx, sy, glowR);
    glow.addColorStop(0, `rgba(${rgb}, ${emp ? 0.6 : 0.45})`);
    glow.addColorStop(0.55, `rgba(${rgb}, ${emp ? 0.22 : 0.14})`);
    glow.addColorStop(1, `rgba(${rgb}, 0)`);
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(sx, sy, glowR, 0, TAU);
    ctx.fill();
    ctx.globalCompositeOperation = 'source-over';

    // Ядро сферы.
    const core = ctx.createRadialGradient(sx - radius * 0.3, sy - radius * 0.35, radius * 0.1, sx, sy, radius);
    core.addColorStop(0, '#ffffff');
    core.addColorStop(0.3, `rgba(${rgb}, 0.98)`);
    core.addColorStop(1, `rgba(${rgb}, 0.68)`);
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.arc(sx, sy, radius, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = emp ? `rgba(255, 255, 255, ${0.55 + 0.25 * Math.sin(time * 9)})` : `rgba(255, 255, 255, 0.3)`;
    ctx.lineWidth = emp ? 2.5 : 1.5;
    ctx.stroke();

    // Стихийные детали (недорогие, без лишних циклов).
    if (owner.mageElement === 'electric') {
      ctx.strokeStyle = `rgba(186, 230, 253, ${emp ? 0.85 : 0.5})`;
      ctx.lineWidth = 1.6;
      const spokes = emp ? 5 : 3;
      for (let i = 0; i < spokes; i++) {
        const a = time * 5 + (i / spokes) * TAU;
        ctx.beginPath();
        ctx.moveTo(sx + Math.cos(a) * radius * 0.7, sy + Math.sin(a) * radius * 0.7);
        ctx.lineTo(
          sx + Math.cos(a + 0.18) * radius * 1.35,
          sy + Math.sin(a + 0.18) * radius * 1.35
        );
        ctx.lineTo(sx + Math.cos(a + 0.06) * radius * 1.8, sy + Math.sin(a + 0.06) * radius * 1.8);
        ctx.stroke();
      }
    } else if (owner.mageElement === 'fire') {
      ctx.fillStyle = `rgba(253, 186, 116, ${0.7 + 0.2 * Math.sin(time * 11)})`;
      ctx.beginPath();
      ctx.arc(sx + Math.sin(time * 7) * radius * 0.5, sy - radius * 0.7, radius * 0.16, 0, TAU);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(sx - Math.cos(time * 6) * radius * 0.55, sy - radius * 0.5, radius * 0.12, 0, TAU);
      ctx.fill();
    } else if (owner.mageElement === 'earth') {
      ctx.strokeStyle = `rgba(217, 249, 157, ${emp ? 0.8 : 0.5})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(sx, sy, radius * 1.28, time * 1.6, time * 1.6 + Math.PI * 1.25);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(sx, sy, radius * 1.28, time * 1.6 + Math.PI, time * 1.6 + Math.PI * 2.25);
      ctx.stroke();
    }

    if (emp) {
      ctx.strokeStyle = `rgba(${rgb}, 0.55)`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(sx, sy, attackRadius * (0.92 + 0.06 * Math.sin(time * 7)), 0, TAU);
      ctx.stroke();
    }

    // Индикатор истощения маны.
    if (owner.manaExhausted) {
      ctx.fillStyle = 'rgba(248, 113, 113, 0.75)';
      ctx.font = '700 11px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Мана истощена', sx, sy - attackRadius - 8);
    }

    ctx.restore();
  }

  drawEnemy(ctx, e, time) {
    if (e.isBoss) {
      this.drawShadow(ctx, e.x, e.y + e.radius * 0.62, e.radius * 1.0, e.radius * 0.42, 0.5);
      ctx.save();
      ctx.translate(e.x, e.y);
      if (e.bossId === 'butcher') drawButcher(ctx, e, time);
      else if (e.bossId === 'weaver') drawWeaver(ctx, e, time);
      else drawChaosLord(ctx, e, time);
      ctx.restore();
      return;
    }

    if (e.kind === 'flyer') {
      const bob = Math.sin(time * 3.2 + e.seed) * 4;
      this.drawShadow(ctx, e.x, e.y + 6, 15, 6, 0.32);
      ctx.save();
      ctx.translate(e.x, e.y - e.hover + bob);
      drawWraith(ctx, e, time);
      ctx.restore();
      return;
    }

    this.drawShadow(ctx, e.x, e.y + e.radius * 0.62, e.radius * 1.0, e.radius * 0.42, 0.42);
    ctx.save();
    ctx.translate(e.x, e.y);
    if (e.kind === 'runner') drawRunner(ctx, e, time);
    else if (e.kind === 'brute') drawBrute(ctx, e, time);
    else if (e.kind === 'caster') drawCaster(ctx, e, time);
    else if (e.kind === 'support') drawSupportEnemy(ctx, e, time);
    else if (e.kind === 'elite') drawElite(ctx, e, time);
    else drawGhoul(ctx, e, time);
    ctx.restore();
  }

  drawScreenOverlay(ctx, g, state) {
    // Постоянная тёмная виньетка
    const w = this.cssW;
    const h = this.cssH;
    const cx = w / 2;
    const cy = h / 2;
    const maxR = Math.hypot(cx, cy);

    const vg = ctx.createRadialGradient(cx, cy, maxR * 0.46, cx, cy, maxR * 1.02);
    vg.addColorStop(0, 'rgba(0, 0, 0, 0)');
    vg.addColorStop(1, 'rgba(3, 2, 9, 0.62)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, w, h);

    // Красная пульсация при низком здоровье / получении урона
    const p = g.player;
    if (p && (state === 'playing' || state === 'paused' || state === 'upgrade') && !p.dead) {
      const hpRatio = p.hp / p.maxHp;
      const low = clamp((0.36 - hpRatio) / 0.36, 0, 1);
      const danger = Math.max(low * (0.55 + 0.45 * Math.sin(g.time * 6.5)), p.hurtFlash * 0.85, g.effects.flashAlpha * 0.0);
      if (danger > 0.02) {
        const pulse = ctx.createRadialGradient(cx, cy, maxR * 0.38, cx, cy, maxR * 0.98);
        pulse.addColorStop(0, 'rgba(160, 10, 20, 0)');
        pulse.addColorStop(1, `rgba(190, 15, 25, ${0.5 * danger})`);
        ctx.fillStyle = pulse;
        ctx.fillRect(0, 0, w, h);
      }
    }

    // Цветная вспышка (урон, взрывы боссов)
    if (g.effects.flashAlpha > 0.01) {
      ctx.fillStyle = `rgba(${g.effects.flashColor}, ${clamp(g.effects.flashAlpha, 0, 0.6)})`;
      ctx.fillRect(0, 0, w, h);
    }
  }
}
