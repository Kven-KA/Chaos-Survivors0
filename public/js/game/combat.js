// Боевая система: снаряды игрока (стрелы), снаряды врагов, взмах меча.

import { BOUNDS, WORLD } from './config.js';
import { TAU, clamp, pointInArc, rand } from '../core/utils.js';

function segDist2(ax, ay, bx, by, px, py) {
  const abx = bx - ax;
  const aby = by - ay;
  const len2 = abx * abx + aby * aby;
  let t = len2 > 0 ? ((px - ax) * abx + (py - ay) * aby) / len2 : 0;
  t = clamp(t, 0, 1);
  const cx = ax + abx * t;
  const cy = ay + aby * t;
  const dx = px - cx;
  const dy = py - cy;
  return dx * dx + dy * dy;
}

export class CombatSystem {
  constructor(game) {
    this.game = game;
    this.arrows = [];
    this.enemyOrbs = [];
  }

  reset() {
    this.arrows = [];
    this.enemyOrbs = [];
  }

  // ---------------------------------------------------------------- стрелы
  fireArrows(player, game) {
    const n = Math.max(1, Math.round(player.projectiles));
    const baseAngle = player.facing;
    for (let i = 0; i < n; i++) {
      const offset = n === 1 ? 0 : (i - (n - 1) / 2) * player.spread;
      const angle = baseAngle + offset;
      const sx = player.x + Math.cos(angle) * (player.radius + 4);
      const sy = player.y + Math.sin(angle) * (player.radius + 4);
      this.arrows.push({
        x: sx,
        y: sy,
        vx: Math.cos(angle) * player.projectileSpeed,
        vy: Math.sin(angle) * player.projectileSpeed,
        speed: player.projectileSpeed,
        angle,
        damage: player.damage,
        rangeLeft: player.range,
        pierce: player.pierce,
        radius: 5,
        hitIds: new Set(),
        trailTimer: 0,
      });
    }

    game.audio.play('shoot');

    // Вспышка у лука
    const mx = player.x + Math.cos(baseAngle) * (player.radius + 14);
    const my = player.y + Math.sin(baseAngle) * (player.radius + 14);
    game.effects.burst(mx, my, {
      count: 4,
      colors: ['#99f6e4', '#ccfbf1', '#fef3c7'],
      speed: [50, 150],
      life: [0.1, 0.24],
      size: [1.5, 3.2],
      type: 'spark',
      angle: baseAngle,
      spread: 0.9,
    });
  }

  updateArrows(dt, game) {
    const arrows = this.arrows;
    for (let i = arrows.length - 1; i >= 0; i--) {
      const a = arrows[i];
      const prevX = a.x;
      const prevY = a.y;
      a.x += a.vx * dt;
      a.y += a.vy * dt;
      a.rangeLeft -= a.speed * dt;

      // След
      a.trailTimer -= dt;
      if (a.trailTimer <= 0) {
        a.trailTimer = 0.032;
        game.effects.addParticle({
          type: 'ember',
          x: a.x - Math.cos(a.angle) * 14 + rand(-2, 2),
          y: a.y - Math.sin(a.angle) * 14 + rand(-2, 2),
          vx: rand(-12, 12),
          vy: rand(-12, 12),
          life: 0.3,
          maxLife: 0.3,
          size: rand(1.6, 3),
          color: '#7ff5e3',
          drag: 2,
          gravity: 0,
        });
      }

      if (a.rangeLeft <= 0) {
        game.effects.burst(a.x, a.y, {
          count: 3,
          colors: ['#99f6e4', '#fef3c7'],
          speed: [20, 70],
          life: [0.12, 0.25],
          size: [1.2, 2.6],
          type: 'spark',
        });
        arrows.splice(i, 1);
        continue;
      }

      if (a.x < -20 || a.y < -20 || a.x > WORLD.w + 20 || a.y > WORLD.h + 20) {
        arrows.splice(i, 1);
        continue;
      }

      let removed = false;
      for (const enemy of game.enemies) {
        if (enemy.dead || a.hitIds.has(enemy.id)) continue;
        const rr = enemy.radius + a.radius;
        if (segDist2(prevX, prevY, a.x, a.y, enemy.x, enemy.y) <= rr * rr) {
          const hitX = clamp(enemy.x - Math.cos(a.angle) * enemy.radius * 0.4, prevX, a.x);
          const hitY = clamp(enemy.y - Math.sin(a.angle) * enemy.radius * 0.4, prevY, a.y);

          const dmg = enemy.takeDamage(a.damage, game, {
            knockback: { x: a.vx * 0.17, y: a.vy * 0.17 },
            hitAngle: a.angle + Math.PI,
            colors: ['#99f6e4', '#fef3c7', '#5eead4'],
            source: 'arrow',
          });

          game.effects.burst(hitX, hitY, {
            count: 6,
            colors: ['#ccfbf1', '#5eead4', '#fde68a'],
            speed: [70, 240],
            life: [0.15, 0.4],
            size: [1.6, 4],
            type: 'spark',
            angle: a.angle + Math.PI,
            spread: 2.1,
          });

          a.hitIds.add(enemy.id);
          a.pierce -= 1;

          // Пробивание: стрела летит дальше, но слабее.
          if (a.pierce < 0) {
            arrows.splice(i, 1);
            removed = true;
            break;
          }
          a.damage *= 0.8;
          void dmg;
        }
      }
      if (removed) continue;
    }
  }

  // ---------------------------------------------------------------- взмах меча
  playerSlash(player, game) {
    const { x, y, facing, range, arc, radius } = player;
    let hits = 0;

    for (const enemy of game.enemies) {
      if (enemy.dead) continue;
      // Проверяем по центру врага с учётом его радиуса (сектор + габарит).
      if (!pointInArc(enemy.x, enemy.y, x, y, facing, arc, range, enemy.radius * 0.8)) continue;

      const ea = Math.atan2(enemy.y - y, enemy.x - x);
      const kb = 430 * player.knockbackMul;
      enemy.takeDamage(player.damage, game, {
        knockback: { x: Math.cos(ea) * kb, y: Math.sin(ea) * kb },
        stun: player.stunOnHit,
        hitAngle: ea,
        colors: ['#fde68a', '#fff7d6', '#fb923c'],
        isSlash: true,
        source: 'slash',
      });
      hits++;
    }

    game.effects.slash({
      x,
      y,
      angle: facing,
      range: range + (hits > 0 ? 4 : 0),
      arc,
      rgb: '255, 214, 130',
    });

    if (player.hasShockwave) {
      game.effects.ring(x + Math.cos(facing) * range * 0.35, y + Math.sin(facing) * range * 0.35, {
        startRadius: range * 0.3,
        endRadius: range * 1.15,
        life: 0.34,
        width: 6,
        color: '255, 190, 110',
      });
    }

    // Небольшая тряска при попадании
    if (hits > 0) game.effects.shake(3.2 + Math.min(3, hits * 0.6));
    void radius;
  }

  // ---------------------------------------------------------------- снаряды врагов
  spawnEnemyOrb(x, y, angle, opts = {}) {
    const speed = opts.speed ?? 300;
    this.enemyOrbs.push({
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      speed,
      angle,
      radius: opts.radius ?? 8.5,
      damage: opts.damage ?? 10,
      rangeLeft: opts.range ?? 800,
      rgb: opts.rgb || '244, 114, 182',
      source: opts.source || 'enemy',
      seed: Math.random() * 10,
    });
  }

  updateEnemyOrbs(dt, game) {
    const p = game.player;
    const orbs = this.enemyOrbs;
    for (let i = orbs.length - 1; i >= 0; i--) {
      const o = orbs[i];
      const prevX = o.x;
      const prevY = o.y;
      o.x += o.vx * dt;
      o.y += o.vy * dt;
      o.rangeLeft -= o.speed * dt;

      if (
        o.rangeLeft <= 0 ||
        o.x < BOUNDS.minX - 30 ||
        o.y < BOUNDS.minY - 30 ||
        o.x > BOUNDS.maxX + 30 ||
        o.y > BOUNDS.maxY + 30
      ) {
        orbs.splice(i, 1);
        continue;
      }

      // Хитбокс игрока по снарядам чуть меньше спрайта — так честнее уклоняться.
      const hitR = p.radius * 0.72 + o.radius;
      if (!p.dead && segDist2(prevX, prevY, o.x, o.y, p.x, p.y) <= hitR * hitR) {
        p.takeDamage(o.damage, game, { source: o.source });
        game.effects.burst(o.x, o.y, {
          count: 7,
          colors: ['#fbcfe8', '#f472b6', '#ffffff'],
          speed: [50, 200],
          life: [0.15, 0.4],
          size: [1.6, 4],
          type: 'spark',
        });
        orbs.splice(i, 1);
        continue;
      }
    }
  }

  update(dt, game) {
    this.updateArrows(dt, game);
    this.updateEnemyOrbs(dt, game);
  }

  // Очистка при победе/поражении/перезапуске.
  clearEnemyProjectiles() {
    this.enemyOrbs = [];
  }
}
