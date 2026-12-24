// Боевая система: снаряды игрока (стрелы/сгустки), снаряды врагов,
// взмахи клинка и круговая аура жрицы. Урон учитывает Chaos-модификаторы,
// критические удары и ограничен по конечным значениям.

import { BOUNDS, WORLD, MAGE, STAT_CAPS } from './config.js';
import { TAU, clamp, pointInArc, rand } from '../core/utils.js';

const PRIESTESS_SELF_HEAL_RATIO = 0.1;
const EXECUTE_THRESHOLD = 0.35;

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

function safeMul(v) {
  return Number.isFinite(v) && v > 0 ? v : 1;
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

  // Множитель урона игрока из Chaos-событий/эффектов.
  damageMul(game) {
    if (game && typeof game.damageMultiplier === 'function') {
      const v = game.damageMultiplier();
      return safeMul(v);
    }
    if (game && game.chaos && Number.isFinite(game.chaos.playerDamageMul)) {
      return safeMul(game.chaos.playerDamageMul);
    }
    return 1;
  }

  rollDamage(player, game) {
    let dmg = player.damage * this.damageMul(game);
    let crit = false;
    const chance = Number.isFinite(player.critChance) ? clamp(player.critChance, 0, 1) : 0;
    if (chance > 0 && Math.random() < chance) {
      dmg *= Number.isFinite(player.critMul) ? Math.max(1, player.critMul) : 2;
      crit = true;
    }
    return { dmg, crit };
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
        kind: 'arrow',
        x: sx,
        y: sy,
        vx: Math.cos(angle) * player.projectileSpeed,
        vy: Math.sin(angle) * player.projectileSpeed,
        speed: player.projectileSpeed,
        angle,
        damage: player.damage * this.damageMul(game),
        rangeLeft: player.range,
        pierce: player.pierce,
        splash: 0,
        radius: 5,
        stun: Number.isFinite(player.arrowStun) ? player.arrowStun : 0,
        hitIds: new Set(),
        trailTimer: 0,
      });
    }

    game.audio.play('shoot');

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

  // ---------------------------------------------------------------- сгустки мага
  fireBolts(player, game) {
    const n = Math.max(1, Math.round(player.projectiles));
    const baseAngle = player.facing;
    for (let i = 0; i < n; i++) {
      const offset = n === 1 ? 0 : (i - (n - 1) / 2) * (player.spread * 1.6);
      const angle = baseAngle + offset;
      const sx = player.x + Math.cos(angle) * (player.radius + 6);
      const sy = player.y + Math.sin(angle) * (player.radius + 6);
      this.arrows.push({
        kind: 'bolt',
        x: sx,
        y: sy,
        vx: Math.cos(angle) * player.projectileSpeed,
        vy: Math.sin(angle) * player.projectileSpeed,
        speed: player.projectileSpeed,
        angle,
        damage: player.damage * this.damageMul(game),
        rangeLeft: player.range,
        pierce: 0,
        splash: Math.max(40, player.splash || 70),
        radius: 9,
        hitIds: new Set(),
        trailTimer: 0,
        rgb: '192, 132, 252',
      });
    }
    game.audio.play('cast');
    const mx = player.x + Math.cos(baseAngle) * (player.radius + 16);
    const my = player.y + Math.sin(baseAngle) * (player.radius + 16);
    game.effects.ring(mx, my, {
      startRadius: 4,
      endRadius: 24,
      life: 0.24,
      width: 3,
      color: '192, 132, 252',
    });
    game.effects.burst(mx, my, {
      count: 6,
      colors: ['#c084fc', '#f0abfc', '#ffffff'],
      speed: [40, 160],
      life: [0.15, 0.35],
      size: [1.5, 3.5],
      type: 'spark',
      angle: baseAngle,
      spread: 1.1,
    });
  }

  // ---------------------------------------------------------------- сфера мага 2.1
  getSphereTickDamage(player, spec, empowered) {
    const base =
      player.damage * (spec.damageMul || 1) * (empowered ? MAGE.empowered.damageMul : 1) +
      (Number.isFinite(player.sphereDamage) ? player.sphereDamage : 0) +
      (Number.isFinite(player.sphereBurst) ? player.sphereBurst : 0);
    return Math.max(1, base) * this.damageMul(this.game);
  }

  applySphereHitDamage(player, enemy, game, spec, empowered, critAllowed = true) {
    const dmgMul = this.damageMul(game);
    const scale = (spec.damageMul || 1) * (empowered ? MAGE.empowered.damageMul : 1);
    const flat = (Number.isFinite(player.sphereDamage) ? player.sphereDamage : 0) + (Number.isFinite(player.sphereBurst) ? player.sphereBurst : 0);
    let dmg = Math.max(1, player.damage * scale * dmgMul + flat);
    let crit = false;
    if (critAllowed) {
      const chance = Number.isFinite(player.critChance) ? clamp(player.critChance, 0, 1) : 0;
      if (chance > 0 && Math.random() < chance) {
        dmg *= Number.isFinite(player.critMul) ? Math.max(1, player.critMul) : 2;
        crit = true;
      }
    }
    if (enemy.isBoss) dmg *= spec.bossMul || 1;
    if (enemy.maxHp > 0 && enemy.hp / enemy.maxHp <= EXECUTE_THRESHOLD) {
      const exec = Number.isFinite(player.executeBonus) ? clamp(player.executeBonus, 0, STAT_CAPS.executeBonus) : 0;
      if (exec > 0) {
        dmg *= 1 + exec;
        crit = true;
      }
      const execFlat = Number.isFinite(player.executeFlat) ? Math.max(0, player.executeFlat) : 0;
      if (execFlat > 0) dmg += execFlat;
    }
    return { dmg, crit };
  }

  applyBurn(enemy, player, game, spec, empowered) {
    // Горение растёт только от плоских улучшений (никаких процентных
    // множителей урона от улучшений).
    const baseRate = spec.burnDamage || 3;
    const flatBonus = Number.isFinite(player.burnBonus) ? Math.max(0, player.burnBonus) : 0;
    const emp = empowered ? 1.35 : 1;
    const duration = (spec.burnDuration || 2.4) + (Number.isFinite(player.burnDurationBonus) ? Math.max(0, player.burnDurationBonus) : 0) + (empowered ? 0.35 : 0);
    const tickInterval = Math.max(0.15, spec.burnTickInterval || 0.55);
    const damage = (baseRate + flatBonus) * emp * this.damageMul(game) * (enemy.isBoss ? spec.bossMul || 1 : 1);
    if (enemy.mageBurn) {
      enemy.mageBurn.timer = Math.max(enemy.mageBurn.timer, duration);
      enemy.mageBurn.damage = Math.max(enemy.mageBurn.damage, damage);
    } else {
      enemy.mageBurn = {
        timer: duration,
        tickTimer: Math.min(0.22, tickInterval),
        tickInterval,
        damage,
        rgb: spec.rgb || '251, 146, 60',
      };
    }
  }

  mageSphereTick(player, game, empowered = false) {
    const sphere = player.sphere;
    if (!sphere) return { hits: 0, chained: 0 };
    const spec = player.getMageSpec ? player.getMageSpec() : MAGE[player.mageElement] || MAGE.neutral;
    const attackRadius = player.getSphereAttackRadius
      ? player.getSphereAttackRadius()
      : Math.min(STAT_CAPS.sphereArea, (player.sphereAttackRadius || MAGE.base.attackRadius) * (spec.areaMul || 1));
    const colors = {
      fire: ['#fb923c', '#fde68a', '#ffedd5'],
      electric: ['#38bdf8', '#bae6fd', '#ffffff'],
      earth: ['#a3e635', '#d9f99d', '#fef3c7'],
      neutral: ['#7dd3fc', '#bae6fd', '#ffffff'],
    }[spec.id] || ['#7dd3fc', '#bae6fd', '#ffffff'];

    const primary = [];
    for (const enemy of game.enemies) {
      if (!enemy || enemy.dead) continue;
      const d = Math.hypot(enemy.x - sphere.x, enemy.y - sphere.y);
      if (d > attackRadius + enemy.radius * 0.5) continue;
      const { dmg, crit } = this.applySphereHitDamage(player, enemy, game, spec, empowered);
      const stunBase = spec.stun || 0;
      const stun = stunBase > 0 ? (stunBase + (player.mageStunBonus || 0)) * (empowered ? 1.25 : 1) : 0;
      enemy.takeDamage(dmg, game, {
        colors,
        source: `mage-${spec.id}`,
        stun,
        big: crit,
        hitAngle: Math.atan2(enemy.y - sphere.y, enemy.x - sphere.x),
        textColor: spec.id === 'fire' ? '#fdba74' : spec.id === 'electric' ? '#7dd3fc' : spec.id === 'earth' ? '#bef264' : '#e0f2fe',
      });
      if (!enemy.dead) {
        primary.push(enemy);
        if (spec.id === 'fire') {
          this.applyBurn(enemy, player, game, spec, empowered);
        } else if (spec.id === 'earth') {
          const slowDur = (spec.slowDuration || 1.5) + (player.earthSlowBonus || 0);
          enemy.slowTimer = Math.max(enemy.slowTimer || 0, slowDur * (empowered ? 1.25 : 1));
          enemy.slowMul = Math.min(Number.isFinite(enemy.slowMul) ? enemy.slowMul : 1, spec.slowMul || 0.66);
        }
      }
    }

    let chained = 0;
    const hitSet = new Set(primary);
    if (spec.id === 'electric' && primary.length > 0) {
      const maxChain = MAGE.base.maxChainTargets;
      const baseChains = (spec.chainCount || 0) + (Number.isFinite(player.chainBonus) ? Math.max(0, player.chainBonus) : 0);
      const extra = empowered ? spec.empoweredChainBonus || 0 : 0;
      const chainCount = Math.min(maxChain - 1, Math.floor(baseChains + extra));
      const range = (spec.chainRange || MAGE.base.chainRange) + (player.chainRangeBonus || 0);
      const falloff = spec.chainFalloff || 0.68;
      const stunBase = spec.stun || 0;
      for (const start of primary) {
        let fromX = start.x;
        let fromY = start.y;
        let mul = falloff;
        for (let hop = 0; hop < chainCount && !start.dead; hop++) {
          let best = null;
          let bestD = Infinity;
          for (const enemy of game.enemies) {
            if (!enemy || enemy.dead || hitSet.has(enemy)) continue;
            const d = Math.hypot(enemy.x - fromX, enemy.y - fromY);
            if (d <= range + enemy.radius && d < bestD) {
              bestD = d;
              best = enemy;
            }
          }
          if (!best) break;
          hitSet.add(best);
          const scaled = this.applySphereHitDamage(player, best, game, spec, empowered);
          const chainDmg = Math.max(1, scaled.dmg * mul);
          mul *= falloff;
          best.takeDamage(chainDmg, game, {
            colors,
            source: 'mage-electric-chain',
            stun: stunBase > 0 ? (stunBase + (player.mageStunBonus || 0)) * (empowered ? 1.25 : 1) : 0,
            big: false,
            hitAngle: Math.atan2(best.y - fromY, best.x - fromX),
            textColor: '#7dd3fc',
          });
          game.effects.ring(best.x, best.y, {
            startRadius: 4,
            endRadius: 26,
            life: 0.22,
            width: 3,
            color: spec.rgb || '56, 189, 248',
          });
          fromX = best.x;
          fromY = best.y;
          chained++;
          if (best.dead) break;
        }
      }
    }

    // Земля: щит за попадания (усиленный вариант — прочнее).
    if (spec.id === 'earth' && primary.length > 0) {
      const gain =
        ((spec.shieldPerPulse || 6) + (player.earthShieldBonus || 0)) *
        (primary.length >= 2 ? 1.25 : 1) *
        (empowered ? 1.5 : 1);
      const before = Number.isFinite(player.shield) ? player.shield : 0;
      player.shield = clamp(before + gain, 0, STAT_CAPS.shield);
      const added = player.shield - before;
      if (added > 0.5) {
        game.effects.text(player.x, player.y - 40, `+${Math.round(added)} щит`, {
          color: '#bef264',
          size: 14,
          life: 0.65,
        });
      }
    }

    // Визуальные эффекты сферы.
    game.effects.ring(sphere.x, sphere.y, {
      startRadius: Math.max(4, attackRadius * 0.25),
      endRadius: attackRadius,
      life: 0.3,
      width: empowered ? 5 : 3,
      color: spec.rgb || '125, 211, 252',
    });
    if (primary.length > 0) {
      game.effects.burst(sphere.x, sphere.y, {
        count: empowered ? 8 : 5,
        colors,
        speed: [40, empowered ? 190 : 130],
        life: [0.16, 0.38],
        size: [1.6, 3.8],
        type: 'spark',
      });
    }
    return { hits: primary.length, chained };
  }

  updateEnemyDots(dt, game) {
    for (const enemy of game.enemies) {
      if (!enemy || enemy.dead) continue;
      const burn = enemy.mageBurn;
      if (!burn) continue;
      burn.timer -= dt;
      burn.tickTimer -= dt;
      let ticks = 0;
      while (burn.tickTimer <= 0 && burn.timer > 0 && !enemy.dead && ticks < 6) {
        burn.tickTimer += Math.max(0.15, burn.tickInterval || 0.55);
        ticks++;
        enemy.takeDamage(burn.damage, game, {
          silent: true,
          source: 'mage-burn',
        });
        if (!enemy.dead) {
          game.effects.addParticle({
            type: 'ember',
            x: enemy.x + rand(-8, 8),
            y: enemy.y - 6 + rand(-8, 8),
            vx: rand(-10, 10),
            vy: rand(-50, -18),
            life: 0.32,
            maxLife: 0.32,
            size: rand(1.6, 3),
            color: '#fb923c',
            drag: 1.5,
            gravity: 0,
          });
        }
      }
      if (burn.timer <= 0 || enemy.dead) delete enemy.mageBurn;
    }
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
          color: a.kind === 'bolt' ? '#d8b4fe' : '#7ff5e3',
          drag: 2,
          gravity: 0,
        });
      }

      if (a.rangeLeft <= 0) {
        game.effects.burst(a.x, a.y, {
          count: 3,
          colors: a.kind === 'bolt' ? ['#c084fc', '#f0abfc'] : ['#99f6e4', '#fef3c7'],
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

          const dealt = enemy.takeDamage(a.damage, game, {
            knockback: { x: a.vx * 0.17, y: a.vy * 0.17 },
            hitAngle: a.angle + Math.PI,
            colors: a.kind === 'bolt' ? ['#c084fc', '#f0abfc', '#ffffff'] : ['#99f6e4', '#fef3c7', '#5eead4'],
            source: a.kind === 'bolt' ? 'bolt' : 'arrow',
            stun: a.stun || 0,
            big: a.kind === 'bolt',
          });

          game.effects.burst(hitX, hitY, {
            count: a.kind === 'bolt' ? 10 : 6,
            colors: a.kind === 'bolt' ? ['#c084fc', '#f0abfc', '#ffffff'] : ['#ccfbf1', '#5eead4', '#fde68a'],
            speed: [70, 240],
            life: [0.15, 0.4],
            size: [1.6, 4],
            type: 'spark',
            angle: a.angle + Math.PI,
            spread: 2.1,
          });

          if (a.splash > 0) {
            this.splashDamage(a, enemy, game, hitX, hitY);
            arrows.splice(i, 1);
            removed = true;
            break;
          }

          a.hitIds.add(enemy.id);
          a.pierce -= 1;
          void dealt;

          if (a.pierce < 0) {
            arrows.splice(i, 1);
            removed = true;
            break;
          }
          a.damage *= 0.8;
        }
      }
      if (removed) continue;
    }
  }

  splashDamage(projectile, directTarget, game, x, y) {
    const radius = projectile.splash;
    game.effects.ring(x, y, {
      startRadius: radius * 0.25,
      endRadius: radius,
      life: 0.35,
      width: 6,
      color: '192, 132, 252',
    });
    game.effects.burst(x, y, {
      count: 14,
      colors: ['#c084fc', '#f0abfc', '#ffffff'],
      speed: [60, 280],
      life: [0.25, 0.55],
      size: [2, 5],
      type: 'spark',
    });
    game.effects.shake(4);
    game.audio.play('slam');
    for (const enemy of game.enemies) {
      if (enemy.dead || enemy === directTarget) continue;
      if (Math.hypot(enemy.x - x, enemy.y - y) <= radius + enemy.radius * 0.6) {
        enemy.takeDamage(projectile.damage * 0.62, game, {
          knockback: {
            x: (enemy.x - x) * 3.2,
            y: (enemy.y - y) * 3.2,
          },
          hitAngle: Math.atan2(enemy.y - y, enemy.x - x),
          colors: ['#c084fc', '#f0abfc', '#ffffff'],
          source: 'splash',
        });
      }
    }
  }

  // ---------------------------------------------------------------- взмах меча
  playerSlash(player, game) {
    const { x, y, facing, range, arc, radius } = player;
    let hits = 0;

    for (const enemy of game.enemies) {
      if (enemy.dead) continue;
      if (!pointInArc(enemy.x, enemy.y, x, y, facing, arc, range, enemy.radius * 0.8)) continue;

      const ea = Math.atan2(enemy.y - y, enemy.x - x);
      const kb = 430 * player.knockbackMul;
      let { dmg, crit } = this.rollDamage(player, game);
      if (enemy.maxHp > 0 && enemy.hp / enemy.maxHp <= EXECUTE_THRESHOLD) {
        const exec = Number.isFinite(player.executeBonus) ? clamp(player.executeBonus, 0, STAT_CAPS.executeBonus) : 0;
        if (exec > 0) {
          dmg *= 1 + exec;
          crit = true;
        }
        const execFlat = Number.isFinite(player.executeFlat) ? Math.max(0, player.executeFlat) : 0;
        if (execFlat > 0) dmg += execFlat;
      }
      enemy.takeDamage(dmg, game, {
        knockback: { x: Math.cos(ea) * kb, y: Math.sin(ea) * kb },
        stun: player.stunOnHit,
        hitAngle: ea,
        colors: crit ? ['#fda4af', '#f472b6', '#ffffff'] : ['#fde68a', '#fff7d6', '#fb923c'],
        isSlash: true,
        big: crit,
        source: 'slash',
      });
      if (crit) {
        game.effects.text(enemy.x, enemy.y - enemy.radius - 28, 'КРИТ!', {
          color: '#f9a8d4',
          size: 18,
          life: 0.75,
        });
        game.effects.ring(enemy.x, enemy.y, { startRadius: 4, endRadius: 34, life: 0.25, width: 3, color: '244, 114, 182' });
      }
      hits++;
    }

    game.effects.slash({
      x,
      y,
      angle: facing,
      range: range + (hits > 0 ? 4 : 0),
      arc,
      rgb: player.classId === 'assassin' ? '255, 150, 210' : player.classId === 'guardian' ? '150, 190, 255' : '255, 214, 130',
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

    if (hits > 0) game.effects.shake(3.2 + Math.min(3, hits * 0.6));
    game.audio.play('slash');
    void radius;
  }

  // ---------------------------------------------------------------- аура жрицы
  // Базовый объём лечения союзников за волну (до силы лечения жрицы).
  getPulseAllyHeal(hits) {
    if (!Number.isFinite(hits) || hits <= 0) return 0;
    return Math.min(7, hits * 1.4);
  }

  playerPulse(player, game) {
    const radius = Math.max(80, player.pulse || player.range || 190);
    let hits = 0;
    for (const enemy of game.enemies) {
      if (enemy.dead) continue;
      const d = Math.hypot(enemy.x - player.x, enemy.y - player.y);
      if (d > radius + enemy.radius * 0.7) continue;
      const ea = Math.atan2(enemy.y - player.y, enemy.x - player.x);
      let { dmg, crit } = this.rollDamage(player, game);
      if (enemy.maxHp > 0 && enemy.hp / enemy.maxHp <= EXECUTE_THRESHOLD) {
        const exec = Number.isFinite(player.executeBonus) ? clamp(player.executeBonus, 0, STAT_CAPS.executeBonus) : 0;
        if (exec > 0) {
          dmg *= 1 + exec;
          crit = true;
        }
        const execFlat = Number.isFinite(player.executeFlat) ? Math.max(0, player.executeFlat) : 0;
        if (execFlat > 0) dmg += execFlat;
      }
      enemy.takeDamage(dmg, game, {
        knockback: { x: Math.cos(ea) * 210, y: Math.sin(ea) * 210 },
        stun: player.stunOnHit,
        hitAngle: ea,
        colors: ['#fde68a', '#fff7d6', '#fef3c7'],
        isSlash: true,
        big: crit,
        source: 'pulse',
      });
      hits++;
    }
    game.effects.slash({
      x: player.x,
      y: player.y,
      angle: 0,
      range: radius,
      arc: TAU,
      rgb: '255, 236, 160',
    });
    game.effects.ring(player.x, player.y, {
      startRadius: 12,
      endRadius: radius,
      life: 0.36,
      width: 6,
      color: '253, 230, 138',
    });
    game.audio.play('nova');
    if (hits > 0) {
      // Обычный объём лечения союзников (с учётом силы лечения жрицы).
      const healPower = Number.isFinite(player.healingPower) ? clamp(player.healingPower, 0, 10) : 1;
      const allyHeal = this.getPulseAllyHeal(hits) * healPower;
      const recipients = typeof game.getPlayers === 'function' ? game.getPlayers() : [player];
      let healedAllies = 0;
      for (const target of recipients) {
        if (!target || target === player || target.dead) continue;
        const got = target.heal(allyHeal, { raw: true });
        if (got > 0) {
          healedAllies += got;
          game.effects.text(target.x, target.y - 38, `+${Math.round(got)}`, {
            color: '#86efac',
            size: 16,
            life: 0.7,
          });
        }
      }
      // Жрица получает ровно 10% от обычного объёма лечения союзника —
      // в том числе в одиночной игре, когда союзников рядом нет.
      const selfAmount = allyHeal * PRIESTESS_SELF_HEAL_RATIO;
      const healed = player.heal(selfAmount, { raw: true });
      if (healed > 0) {
        game.effects.text(player.x, player.y - 38, `+${Math.round(healed)}`, { color: '#86efac', size: 16, life: 0.7 });
        game.audio.play('heal');
      }
      if (healed > 0 || healedAllies > 0) {
        game.effects.shake(2.5 + Math.min(2, hits * 0.4));
      }
    }
  }

  // ---------------------------------------------------------------- снаряды врагов
  spawnEnemyOrb(x, y, angle, opts = {}) {
    const speed = Number.isFinite(opts.speed) ? opts.speed : 300;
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
    const players = typeof game.getPlayers === 'function' ? game.getPlayers() : [game.player];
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

      let hit = false;
      for (const p of players) {
        if (!p || p.dead) continue;
        const hitR = p.radius * 0.72 + o.radius;
        if (segDist2(prevX, prevY, o.x, o.y, p.x, p.y) <= hitR * hitR) {
          p.takeDamage(o.damage, game, { source: o.source });
          game.effects.burst(o.x, o.y, {
            count: 7,
            colors: ['#fbcfe8', '#f472b6', '#ffffff'],
            speed: [50, 200],
            life: [0.15, 0.4],
            size: [1.6, 4],
            type: 'spark',
          });
          hit = true;
          break;
        }
      }
      if (hit) {
        orbs.splice(i, 1);
        continue;
      }
    }
  }

  update(dt, game) {
    this.updateArrows(dt, game);
    this.updateEnemyDots(dt, game);
    this.updateEnemyOrbs(dt, game);
  }

  clearEnemyProjectiles() {
    this.enemyOrbs = [];
  }
}
