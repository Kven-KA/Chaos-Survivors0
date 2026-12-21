// Рендерер: камера, фон арены, динамическое пламя, сущности, снаряды и
// экранные оверлеи (виньетка, красная пульсация при низком здоровье).

import { WORLD } from '../game/config.js';
import { TAU, clamp } from '../core/utils.js';
import { getArenaBackground, TORCHES } from './arena.js';
import {
  drawHero,
  drawGhoul,
  drawWraith,
  drawButcher,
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
    const inMenu = state === 'menu' || state === 'classSelect';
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
    list.sort((a, b) => a.y - b.y);

    for (const item of list) {
      if (item.type === 'player') {
        this.drawPlayer(ctx, p, time);
      } else {
        this.drawEnemy(ctx, item.e, time);
      }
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

  drawPlayer(ctx, p, time) {
    const r = p.radius;
    this.drawShadow(ctx, p.x, p.y + r * 0.72, r * 1.05, r * 0.42, 0.45);
    if (p.classId === 'archer') {
      // Подсветка лука/героя цветом класса
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const gr = ctx.createRadialGradient(p.x, p.y, 4, p.x, p.y, 46);
      gr.addColorStop(0, 'rgba(94, 234, 212, 0.10)');
      gr.addColorStop(1, 'rgba(94, 234, 212, 0)');
      ctx.fillStyle = gr;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 46, 0, TAU);
      ctx.fill();
      ctx.restore();
    }

    ctx.save();
    ctx.translate(p.x, p.y);
    // Мигание в кадрах неуязвимости
    if (p.iframes > 0 && p.iframes < 5 && !p.dead) {
      ctx.globalAlpha = 0.58 + 0.42 * Math.sin(time * 46);
    }
    drawHero(ctx, {
      classId: p.classId,
      facing: p.facing,
      time,
      moving: p.moving,
      movePhase: p.movePhase,
      attackTimer: p.attackTimer,
      slashProgress: p.getSlashProgress(),
      slashArc: p.slashArc,
      hurtFlash: p.hurtFlash,
      iframes: p.iframes,
    });
    ctx.restore();
  }

  drawEnemy(ctx, e, time) {
    if (e.isBoss) {
      this.drawShadow(ctx, e.x, e.y + e.radius * 0.62, e.radius * 1.0, e.radius * 0.42, 0.5);
      ctx.save();
      ctx.translate(e.x, e.y);
      if (e.bossId === 'butcher') drawButcher(ctx, e, time);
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
    } else {
      this.drawShadow(ctx, e.x, e.y + e.radius * 0.62, e.radius * 1.0, e.radius * 0.42, 0.42);
      ctx.save();
      ctx.translate(e.x, e.y);
      drawGhoul(ctx, e, time);
      ctx.restore();
    }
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
