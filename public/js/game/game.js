// Game — центральный оркестратор: состояния (меню, выбор класса, игра,
// пауза, улучшение, победа, поражение), камера, поток волн, орбы опыта.

import { GAME, WORLD, BOUNDS } from './config.js';
import { clamp, rand, formatTime } from '../core/utils.js';
import { Input } from '../core/input.js';
import { AudioSystem } from '../core/audio.js';
import { Player } from '../entities/player.js';
import { Enemy } from '../entities/enemy.js';
import { Boss } from '../entities/boss.js';
import { resetEnemyIds } from '../entities/enemyBase.js';
import { CLASSES } from '../entities/classes.js';
import { CombatSystem } from './combat.js';
import { WaveManager, WAVES, getWaveBannerTitles, FINAL_WAVE } from './waves.js';
import { rollUpgradeChoices, getUpgradeSummary } from './upgrades.js';
import {
  loadClassicRecords,
  saveClassicRecords,
  loadEndlessRecords,
  saveEndlessRecords,
  updateEndlessRecords,
} from './records.js';
import { Effects } from '../render/effects.js';
import { Renderer } from '../render/renderer.js';
import { UI } from '../ui/ui.js';

export class Game {
  constructor(canvas) {
    this.canvas = canvas;

    this.audio = new AudioSystem();
    this.input = new Input(this);
    this.effects = new Effects();
    this.combat = new CombatSystem(this);
    this.waves = new WaveManager(this);

    this.camera = {
      x: WORLD.w / 2,
      y: WORLD.h / 2,
      zoom: 1,
      cssW: 1280,
      cssH: 720,
      screenToWorld: (sx, sy) => {
        const cam = this.camera;
        return {
          x: cam.x + (sx - cam.cssW / 2) / cam.zoom,
          y: cam.y + (sy - cam.cssH / 2) / cam.zoom,
        };
      },
    };

    this.state = 'menu';
    this.mode = 'classic';
    this.classId = 'archer';
    this.player = null;
    this.enemies = [];
    this.orbs = [];
    this.boss = null;

    this.time = 0;
    this.menuTime = 0;
    this.kills = 0;
    this.damageDealt = 0;
    this.damageTaken = 0;
    this.wave = 0;
    this.postWaveTimer = 0;
    this.nextAction = null;
    this.pendingUpgradeWave = null;
    this.upgradeWave = 0;
    this.upgradeChoices = [];
    this.upgradeLevels = 0;
    this.upgradeSource = 'wave';
    this.upgradeLevel = 1;
    this.pendingLevelUpgrades = 0;
    this._lastKnownLevel = 1;

    this.ambientTimer = 0;
    this.defeatTimer = 0;
    this.defeatShown = false;

    this.records = loadClassicRecords();
    this.endlessRecords = loadEndlessRecords();

    this.renderer = new Renderer(this, canvas);
    this.ui = new UI(this);
    this.input.attach(canvas);

    this.input.reset();
    this.ui.showScreen('menu');
    this.ui.setHudVisible(false);
    this.ui.updateSoundButtons(this.audio.enabled);
    this.ui.updateMenuRecords(this.records, this.endlessRecords);
    this.ui.updateModeSelection(this.mode);

    // Автопауза при сворачивании вкладки
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.state === 'playing') this.togglePause(true);
    });

    window.addEventListener('blur', () => {
      // На сенсорных устройствах blur может срабатывать при системных жестах — не мешаем игре.
    });

    this._lastFrame = 0;
    this._frame = this._frame.bind(this);
  }

  // ============================================================ ЦИКЛ
  start() {
    this._lastFrame = performance.now();
    requestAnimationFrame(this._frame);
  }

  _frame(now) {
    const dt = clamp((now - this._lastFrame) / 1000, 0, 0.05);
    this._lastFrame = now;
    this.tick(dt);
    requestAnimationFrame(this._frame);
  }

  tick(dt) {
    switch (this.state) {
      case 'playing':
        this.update(dt);
        break;

      case 'menu':
      case 'classSelect':
        this.menuTime += dt;
        this.spawnAmbient(dt);
        this.effects.update(dt);
        break;

      case 'victory':
        this.effects.update(dt);
        break;

      case 'defeat':
        this.effects.update(dt);
        if (!this.defeatShown) {
          this.defeatTimer -= dt;
          if (this.defeatTimer <= 0) {
            this.defeatShown = true;
            this.audio.play('defeat');
            this.ui.showDefeat(this.getRunStats());
          }
        }
        break;

      case 'paused':
      case 'upgrade':
      default:
        // Игровой процесс полностью на паузе.
        break;
    }

    this.updateCamera(dt);
    this.renderer.render(dt);
    this.ui.updateHud();
  }

  // ============================================================ ЗАПУСК / СБРОС
  resetRun() {
    this.effects.reset();
    this.combat.reset();
    this.waves.reset();
    resetEnemyIds();

    this.enemies = [];
    this.orbs = [];
    this.boss = null;
    this.player = null;

    this.time = 0;
    this.kills = 0;
    this.damageDealt = 0;
    this.damageTaken = 0;
    this.wave = 0;
    this.postWaveTimer = 0;
    this.nextAction = null;
    this.pendingUpgradeWave = null;
    this.upgradeWave = 0;
    this.upgradeChoices = [];
    this.upgradeLevels = 0;
    this.upgradeSource = 'wave';
    this.upgradeLevel = 1;
    this.pendingLevelUpgrades = 0;
    this._lastKnownLevel = 1;
    this.defeatTimer = 0;
    this.defeatShown = false;
    this.ambientTimer = 0;
  }

  setMode(mode) {
    this.mode = mode === 'endless' ? 'endless' : 'classic';
    if (this.ui) this.ui.updateModeSelection(this.mode);
  }

  startRun(classId, mode = this.mode) {
    if (!CLASSES[classId]) classId = 'archer';
    this.mode = mode === 'endless' ? 'endless' : 'classic';
    this.resetRun();
    this.classId = classId;

    this.player = new Player(classId, WORLD.w / 2, WORLD.h / 2, this.mode);
    this.camera.x = this.player.x;
    this.camera.y = this.player.y;

    this.audio.unlock();
    this.input.reset();
    this._camInit = false;
    this._camSnap = true;

    this.state = 'playing';
    this.ui.showScreen(null);
    this.ui.setHudVisible(true);
    this.ui.hidePause();
    this.ui.hideUpgrade();
    this.ui.updateClassTheme(classId);

    this.startWave(1);
  }

  toMenu() {
    if (this.mode === 'endless' && this.player) this.recordEndlessRun();
    this.input.reset();
    this.audio.play('click');
    this.resetRun();
    this.state = 'menu';
    this.ui.hidePause();
    this.ui.hideUpgrade();
    this.ui.clearBanner();
    this.ui.setHudVisible(false);
    this.ui.showScreen('menu');
    this.ui.updateMenuRecords(this.records, this.endlessRecords);
  }

  openClassSelect() {
    this.audio.unlock();
    this.audio.play('click');
    this.input.reset();
    this.state = 'classSelect';
    this.ui.clearBanner();
    this.ui.showScreen('classSelect');
    this.ui.setHudVisible(false);
    this.ui.renderClassPreviews();
  }

  togglePause(forcePause = false) {
    if (this.state === 'playing' && forcePause !== false) {
      this.state = 'paused';
      this.input.reset();
      this.ui.showPause();
      this.audio.play('click');
    } else if (this.state === 'paused' && !forcePause) {
      this.state = 'playing';
      this.input.reset();
      this.ui.hidePause();
      this.audio.play('click');
    }
  }

  resumeFromPause() {
    if (this.state !== 'paused') return;
    this.state = 'playing';
    this.input.reset();
    this.ui.hidePause();
    this.audio.play('click');
  }

  toggleSound() {
    const on = this.audio.toggle();
    this.ui.updateSoundButtons(on);
    if (on) this.audio.play('click');
    return on;
  }

  handleHotkey(e) {
    if (e.code === 'Escape' || e.code === 'KeyP') {
      if (this.state === 'playing') this.togglePause(true);
      else if (this.state === 'paused') this.togglePause(false);
      return;
    }
    if (e.code === 'KeyM') {
      this.toggleSound();
      return;
    }
    if (this.state === 'upgrade') {
      if (e.code === 'Digit1' || e.code === 'Numpad1') this.chooseUpgrade(0);
      else if (e.code === 'Digit2' || e.code === 'Numpad2') this.chooseUpgrade(1);
      else if (e.code === 'Digit3' || e.code === 'Numpad3') this.chooseUpgrade(2);
    }
  }

  // ============================================================ ВОЛНЫ
  startWave(n) {
    const def = this.waves.startWave(n, this.mode === 'endless');
    this.wave = n;
    this.nextAction = null;
    this.postWaveTimer = 0;
    this.pendingUpgradeWave = null;

    if (def.boss) {
      this.waves.bossDelay = 1.25;
      this.waves.spawnTimer = 2.0;
      this.audio.play('bossWarn');
    } else {
      this.waves.spawnTimer = 1.15;
      this.audio.play('wave');
    }

    const banner = getWaveBannerTitles(def);
    this.ui.showBanner(banner.title, banner.subtitle, def.boss ? 'boss' : 'wave');
  }

  onWaveCleared(wave) {
    this.waves.stop();
    if (this.mode === 'endless') this.recordEndlessRun();

    if (this.mode !== 'endless' && wave >= FINAL_WAVE) {
      this.scheduleVictory();
      return;
    }

    if (GAME.upgradeWaves.includes(wave)) {
      this.pendingUpgradeWave = wave;
      this.nextAction = 'upgrade';
      this.postWaveTimer = GAME.postWaveDelay;
    } else {
      this.nextAction = 'nextWave';
      this.postWaveTimer = GAME.nextWaveDelay;
      const def = this.waves.def || WAVES[wave - 1];
      if (def) {
        this.ui.showBanner(`ВОЛНА ${wave} ЗАЧИЩЕНА`, 'Следующая волна на подходе…', 'clear');
      }
    }
  }

  updateFlow(dt) {
    // В Endless Mode каждые два уровня героя открывается выбор улучшения.
    if (
      this.state === 'playing' &&
      this.pendingLevelUpgrades > 0 &&
      this.nextAction !== 'victory' &&
      this.player &&
      !this.player.dead
    ) {
      this.openUpgradeScreen(this.wave, { source: 'level', level: this.player.level });
      return;
    }

    if (this.postWaveTimer > 0) {
      this.postWaveTimer -= dt;
      if (this.postWaveTimer > 0) return;
    }

    if (this.nextAction !== null && this.postWaveTimer <= 0) {
      const action = this.nextAction;
      this.nextAction = null;
      if (action === 'nextWave') {
        this.startWave(this.wave + 1);
      } else if (action === 'upgrade') {
        this.openUpgradeScreen(this.pendingUpgradeWave, { source: 'wave' });
      } else if (action === 'victory') {
        this.triggerVictory();
      }
      return;
    }

    if (
      this.state === 'playing' &&
      this.nextAction === null &&
      this.player &&
      !this.player.dead &&
      this.waves.phase === 'active' &&
      !this.waves.hasPendingSpawns() &&
      this.enemies.length === 0
    ) {
      this.onWaveCleared(this.wave);
    }
  }

  // ============================================================ УЛУЧШЕНИЯ
  openUpgradeScreen(wave, opts = {}) {
    if (this.state !== 'playing') return;
    const source = opts.source === 'level' ? 'level' : 'wave';
    if (source === 'level') {
      if (this.pendingLevelUpgrades <= 0) return;
      this.pendingLevelUpgrades -= 1;
      this.upgradeLevel = opts.level || (this.player ? this.player.level : 1);
    } else {
      this.upgradeWave = wave;
    }
    this.upgradeSource = source;
    this.upgradeChoices = rollUpgradeChoices(this.player, GAME.upgradeChoices);
    this.state = 'upgrade';
    this.input.reset();
    this.audio.unlock();
    this.audio.play('upgrade');
    this.ui.showUpgrades(this.upgradeChoices, wave, this.player, {
      source,
      level: this.upgradeLevel,
      mode: this.mode,
    });
  }

  chooseUpgrade(index) {
    if (this.state !== 'upgrade') return;
    const upgrade = this.upgradeChoices[index];
    if (!upgrade) return;

    const source = this.upgradeSource;
    this.player.applyUpgrade(upgrade, this);
    this.upgradeChoices = [];
    this.upgradeLevels += 1;

    this.state = 'playing';
    this.input.reset();
    this.ui.hideUpgrade();
    this.audio.play('upgrade');

    if (source === 'wave') {
      this.postWaveTimer = 1.05;
      this.nextAction = 'nextWave';
      this.pendingUpgradeWave = null;
    }
    this.upgradeSource = 'wave';
  }

  onUpgradeApplied(upgrade) {
    if (!this.player) return;
    const p = this.player;
    this.effects.ring(p.x, p.y, { startRadius: 16, endRadius: 150, life: 0.65, width: 7, color: '253, 224, 71' });
    this.effects.ring(p.x, p.y, { startRadius: 8, endRadius: 96, life: 0.5, width: 4, color: '255, 255, 255' });
    this.effects.burst(p.x, p.y, {
      count: 22,
      colors: ['#fde68a', '#fef3c7', '#ffffff', '#a7f3d0'],
      speed: [70, 280],
      life: [0.4, 0.85],
      size: [2, 5],
      type: 'ember',
    });
    this.effects.text(p.x, p.y - 52, upgrade.title, { color: '#fde68a', size: 19, life: 1.25 });
  }

  // ============================================================ ПОБЕДА / ПОРАЖЕНИЕ
  scheduleVictory() {
    if (this.nextAction === 'victory') return;
    this.waves.stop();
    this.waves.queue.ground = 0;
    this.waves.queue.flyer = 0;
    this.nextAction = 'victory';
    this.postWaveTimer = GAME.victoryDelay;
    this.pendingUpgradeWave = null;

    // Растворяем оставшихся прислужников и снаряды, чтобы игрок не погиб после победы.
    for (const e of this.enemies) {
      if (!e.dead) {
        e.dead = true;
        this.effects.burst(e.x, e.y, {
          count: 12,
          colors: ['#c084fc', '#67e8f9', '#ffffff'],
          speed: [40, 220],
          life: [0.35, 0.7],
          size: [2, 4.5],
          type: 'ember',
        });
      }
    }
    this.enemies = [];
    this.combat.clearEnemyProjectiles();
    for (const t of this.effects.telegraphs) t.life = Math.min(t.life, 0.15);
    if (this.player) this.player.iframes = 999;
    this.boss = null;
  }

  triggerVictory() {
    this.state = 'victory';
    this.input.reset();
    this.audio.play('victory');

    const stats = this.getRunStats();
    const rec = this.records;
    let newRecord = false;
    if (rec.bestTime == null || this.time < rec.bestTime) {
      rec.bestTime = this.time;
      newRecord = true;
    }
    rec.victories = (rec.victories || 0) + 1;
    this.saveRecords();
    stats.newRecord = newRecord;
    stats.bestTime = rec.bestTime;
    stats.victories = rec.victories;

    this.ui.showVictory(stats);
  }

  onPlayerDeath() {
    if (this.state !== 'playing') return;
    if (this.mode === 'endless') this.recordEndlessRun();
    this.state = 'defeat';
    this.defeatTimer = 1.05;
    this.defeatShown = false;
    this.input.reset();
    this.audio.play('bossDeath');
    this.effects.shake(20);
    this.effects.flash('255, 30, 30', 0.45, 2.2);
    const p = this.player;
    this.effects.ring(p.x, p.y, { startRadius: 20, endRadius: 220, life: 0.8, width: 10, color: '255, 70, 60' });
    this.effects.burst(p.x, p.y, {
      count: 36,
      colors: ['#ff6b6b', '#fca5a5', '#fde68a', '#7f1d1d'],
      speed: [80, 380],
      life: [0.4, 0.95],
      size: [2, 5.5],
      type: 'spark',
    });
    this.combat.clearEnemyProjectiles();
  }

  onPlayerDamaged(dmg) {
    this.damageTaken += dmg;
  }

  onLevelUp() {
    if (this.mode === 'endless' && this.player) {
      const level = this.player.level;
      const prev = Math.max(1, this._lastKnownLevel || 1);
      if (Number.isFinite(level) && level > prev) {
        for (let l = prev + 1; l <= level; l++) {
          if (l % 2 === 0) this.pendingLevelUpgrades += 1;
        }
        this._lastKnownLevel = level;
      }
    }
    this.ui.pulseLevel();
  }

  getRunStats() {
    const p = this.player;
    const cls = CLASSES[this.classId];
    return {
      classId: this.classId,
      className: cls ? cls.name : '',
      time: this.time,
      timeStr: formatTime(this.time),
      kills: this.kills,
      level: p ? p.level : 1,
      wave: this.wave,
      upgrades: p ? getUpgradeSummary(p) : [],
      damageDealt: Math.round(this.damageDealt),
      damageTaken: Math.round(this.damageTaken),
      mode: this.mode,
      endlessRecords: this.endlessRecords ? { ...this.endlessRecords } : null,
    };
  }

  loadRecords() {
    return loadClassicRecords();
  }

  saveRecords() {
    saveClassicRecords(this.records);
  }

  recordEndlessRun() {
    if (!this.player) return;
    const stats = this.getRunStats();
    const res = updateEndlessRecords(this.endlessRecords, stats);
    this.endlessRecords = res.records;
    saveEndlessRecords(this.endlessRecords);
  }

  // ============================================================ ОСНОВНОЕ ОБНОВЛЕНИЕ
  update(dt) {
    this.time += dt;

    // Игрок
    this.player.update(dt, this);
    if (this.state !== 'playing') return;

    // Волны и появление врагов
    this.waves.update(dt, this);

    // Враги и боссы
    const enemies = this.enemies;
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (!e.dead) e.update(dt, this);
    }
    if (this.state !== 'playing') return;

    // Снаряды
    this.combat.update(dt, this);
    if (this.state !== 'playing') return;

    // Орбы опыта
    this.updateOrbs(dt);

    // Мягкое расталкивание игрока с врагами
    this.resolvePlayerOverlap();

    // Чистим мёртвых
    if (this.enemies.some((e) => e.dead)) {
      this.enemies = this.enemies.filter((e) => !e.dead);
    }

    // Атмосферные частицы
    this.spawnAmbient(dt);
    this.effects.update(dt);

    // Логика завершения волн и переходов
    this.updateFlow(dt);
  }

  updateCamera(dt) {
    const cam = this.camera;
    const cssW = this.renderer ? this.renderer.cssW : cam.cssW;
    const cssH = this.renderer ? this.renderer.cssH : cam.cssH;
    cam.cssW = cssW;
    cam.cssH = cssH;

    const inMenu = this.state === 'menu' || this.state === 'classSelect' || !this.player;
    if (inMenu) {
      // В меню показываем всю арену целиком.
      cam.x = WORLD.w / 2;
      cam.y = WORLD.h / 2;
      cam.zoom = Math.max(cssW / (WORLD.w * 1.02), cssH / (WORLD.h * 1.02));
      return;
    }

    cam.zoom = clamp(Math.min(cssW / 1280, cssH / 760), GAME.minZoom, GAME.maxZoom);

    const halfW = cssW / (2 * cam.zoom);
    const halfH = cssH / (2 * cam.zoom);
    const player = this.player;

    let tx = player.x;
    let ty = player.y;
    // Лёгкое смещение камеры в сторону прицела, чтобы видеть больше впереди.
    if (this.state === 'playing' && this.input && this.input.mouse.moved) {
      const world = cam.screenToWorld(this.input.mouse.cx, this.input.mouse.cy);
      tx += clamp((world.x - player.x) * 0.12, -70, 70);
      ty += clamp((world.y - player.y) * 0.12, -70, 70);
    }

    const minX = Math.min(halfW, WORLD.w / 2);
    const maxX = Math.max(WORLD.w - halfW, WORLD.w / 2);
    const minY = Math.min(halfH, WORLD.h / 2);
    const maxY = Math.max(WORLD.h - halfH, WORLD.h / 2);
    tx = clamp(tx, minX, maxX);
    ty = clamp(ty, minY, maxY);

    const snap = !this._camInit || this._camSnap;
    if (snap) {
      cam.x = tx;
      cam.y = ty;
      this._camInit = true;
      this._camSnap = false;
    } else {
      const k = 1 - Math.exp(-9 * dt);
      cam.x += (tx - cam.x) * k;
      cam.y += (ty - cam.y) * k;
    }
  }

  // ============================================================ ВРАГИ
  findSpawnPoint(minDistFromPlayer, margin = 110) {
    const p = this.player;
    let best = null;
    let bestDist = -1;
    for (let i = 0; i < 40; i++) {
      const x = rand(BOUNDS.minX + margin, BOUNDS.maxX - margin);
      const y = rand(BOUNDS.minY + margin, BOUNDS.maxY - margin);
      const d = Math.hypot(x - p.x, y - p.y);
      if (d >= minDistFromPlayer) return { x, y };
      if (d > bestDist) {
        bestDist = d;
        best = { x, y };
      }
    }
    return best || { x: BOUNDS.minX + margin, y: BOUNDS.minY + margin };
  }

  spawnEnemy(kind, def) {
    const pos = this.findSpawnPoint(kind === 'flyer' ? 430 : 470, 100);
    const facing = Math.atan2(this.player.y - pos.y, this.player.x - pos.x);
    const enemy = new Enemy(kind, {
      x: pos.x,
      y: pos.y,
      facing,
      wave: this.wave,
      hpMul: def.hpMul,
      dmgMul: def.dmgMul,
      speedMul: def.speedMul,
      xpMul: def.xpMul ?? 1,
    });
    this.enemies.push(enemy);

    const flyer = kind === 'flyer';
    this.effects.ring(pos.x, pos.y - (flyer ? 20 : 0), {
      startRadius: 6,
      endRadius: 44,
      life: 0.38,
      width: 3,
      color: flyer ? '190, 110, 255' : '140, 200, 120',
    });
    this.effects.burst(pos.x, pos.y, {
      count: 7,
      colors: flyer ? ['#c084fc', '#7c3aed', '#f0abfc'] : ['#7f9a6a', '#3f5238', '#b7c9a0'],
      speed: [30, 130],
      life: [0.3, 0.55],
      size: [2, 4.5],
      type: 'ember',
    });
    return enemy;
  }

  spawnBoss(bossId, def) {
    const pos = this.findSpawnPoint(360, 160);
    const facing = Math.atan2(this.player.y - pos.y, this.player.x - pos.x);
    const boss = new Boss(bossId, {
      x: pos.x,
      y: pos.y,
      facing,
      dmgMul: def.dmgMul,
      hpMul: def.bossHpMul ?? 1,
      xpMul: def.xpMul ?? 1,
      wave: this.wave,
    });
    this.enemies.push(boss);
    this.boss = boss;

    const isFinal = bossId === 'chaoslord';
    this.audio.play('roar');
    this.effects.shake(12);
    this.effects.ring(pos.x, pos.y, {
      startRadius: 30,
      endRadius: 300,
      life: 0.75,
      width: 11,
      color: isFinal ? '196, 104, 255' : '255, 96, 56',
    });
    this.effects.ring(pos.x, pos.y, {
      startRadius: 10,
      endRadius: 180,
      life: 0.55,
      width: 6,
      color: '255, 255, 255',
    });
    this.effects.burst(pos.x, pos.y, {
      count: 28,
      colors: isFinal ? ['#c084fc', '#f472b6', '#ffffff', '#67e8f9'] : ['#ff8a4c', '#ffd166', '#b91c1c', '#ffffff'],
      speed: [80, 360],
      life: [0.4, 0.85],
      size: [2, 5.5],
      type: 'spark',
    });
    this.effects.flash(isFinal ? '170, 70, 255' : '255, 90, 50', 0.18, 3);
    return boss;
  }

  countAdds() {
    let n = 0;
    for (const e of this.enemies) if (!e.dead && !e.isBoss) n++;
    return n;
  }

  spawnBossAdd(type, x, y) {
    const def = this.waves.def || WAVES[this.wave - 1] || WAVES[WAVES.length - 1];
    const facing = Math.atan2(this.player.y - y, this.player.x - x);
    const enemy = new Enemy(type, {
      x,
      y,
      facing,
      wave: this.wave,
      hpMul: def.hpMul * 0.72,
      dmgMul: def.dmgMul,
      speedMul: def.speedMul,
      xpMul: def.xpMul ?? 1,
    });
    enemy.isSummoned = true;
    this.enemies.push(enemy);
    return enemy;
  }

  onEnemyKilled(enemy, opts = {}) {
    this.kills++;
    this.waves.killedInWave = (this.waves.killedInWave || 0) + 1;
    const isBoss = !!enemy.isBoss;
    const p = this.player;

    if (enemy.xp) {
      this.spawnXpOrbs(enemy.x, enemy.y, enemy.xp, { big: isBoss });
    }

    if (isBoss) {
      const rgb = enemy.bossId === 'chaoslord' ? '196, 104, 255' : '255, 96, 56';
      this.audio.play('bossDeath');
      this.effects.shake(22);
      this.effects.flash(enemy.bossId === 'chaoslord' ? '180, 80, 255' : '255, 90, 50', 0.35, 2.4);
      this.effects.ring(enemy.x, enemy.y, { startRadius: 30, endRadius: 380, life: 0.95, width: 14, color: rgb });
      this.effects.ring(enemy.x, enemy.y, { startRadius: 20, endRadius: 240, life: 0.7, width: 9, color: '255, 240, 220' });
      this.effects.ring(enemy.x, enemy.y, { startRadius: 10, endRadius: 140, life: 0.5, width: 6, color: rgb });
      this.effects.burst(enemy.x, enemy.y, {
        count: 60,
        colors: ['#ffffff', '#fde68a', '#fb923c', '#f472b6', '#c084fc'],
        speed: [90, 520],
        life: [0.5, 1.3],
        size: [2, 6.5],
        type: 'spark',
      });
      this.effects.burst(enemy.x, enemy.y, {
        count: 16,
        colors: ['#2b1f33', '#40304a', '#1b1222'],
        speed: [20, 140],
        life: [0.6, 1.1],
        size: [12, 24],
        type: 'smoke',
        drag: 2,
      });
      this.effects.burst(enemy.x, enemy.y, {
        count: 24,
        colors: ['#fde68a', '#fbbf24', '#c084fc', '#f472b6'],
        speed: [40, 260],
        life: [0.8, 1.6],
        size: [2, 5],
        type: 'ember',
      });

      if (enemy.clearOwnTelegraphs) enemy.clearOwnTelegraphs(this);
      this.boss = null;

      if (enemy.bossId === 'chaoslord' && this.mode !== 'endless') {
        this.scheduleVictory();
      }
    } else {
      this.audio.play('kill');
      const colors =
        enemy.kind === 'flyer'
          ? ['#c084fc', '#7c3aed', '#f0abfc', '#e9d5ff']
          : ['#8fa87a', '#4d5c46', '#c9b68c', '#e7dcc0'];
      this.effects.burst(enemy.x, enemy.y, {
        count: 13,
        colors,
        speed: [50, 260],
        life: [0.25, 0.6],
        size: [2, 5],
        type: 'spark',
      });
      this.effects.burst(enemy.x, enemy.y, {
        count: 4,
        colors: ['#1e1a26', '#2b2436'],
        speed: [15, 70],
        life: [0.4, 0.7],
        size: [8, 14],
        type: 'smoke',
        drag: 2,
      });
      this.effects.ring(enemy.x, enemy.y, {
        startRadius: 6,
        endRadius: enemy.kind === 'flyer' ? 40 : 34,
        life: 0.3,
        width: 3,
        color: enemy.kind === 'flyer' ? '190, 110, 255' : '160, 170, 130',
      });
    }

    // Вампиризм мечника
    if (!isBoss && p && !p.dead && p.classId === 'swordsman' && p.lifesteal > 0) {
      const healed = p.heal(p.lifesteal);
      if (healed > 0) {
        this.effects.text(p.x + rand(-8, 8), p.y - 34, `+${Math.round(healed)}`, { color: '#86efac', size: 16, life: 0.8 });
        this.effects.burst(p.x, p.y + 6, {
          count: 4,
          colors: ['#86efac', '#bbf7d0', '#22c55e'],
          speed: [20, 80],
          life: [0.3, 0.6],
          size: [1.5, 3.5],
          type: 'ember',
        });
      }
    }

    void opts;
  }

  resolvePlayerOverlap() {
    const p = this.player;
    if (!p || p.dead) return;
    for (const e of this.enemies) {
      if (e.dead || e.kind === 'flyer') continue;
      const minD = e.isBoss ? e.radius * 0.8 + p.radius * 0.65 : e.radius * 0.8 + p.radius * 0.62;
      const dx = p.x - e.x;
      const dy = p.y - e.y;
      const d = Math.hypot(dx, dy);
      if (d < minD) {
        if (d < 0.001) {
          p.x += minD;
        } else {
          const push = minD - d;
          p.x += (dx / d) * push;
          p.y += (dy / d) * push;
        }
        p.x = clamp(p.x, BOUNDS.minX + p.radius, BOUNDS.maxX - p.radius);
        p.y = clamp(p.y, BOUNDS.minY + p.radius, BOUNDS.maxY - p.radius);
      }
    }
  }

  // ============================================================ ОПЫТ
  spawnXpOrbs(x, y, totalXp, opts = {}) {
    const big = !!opts.big;
    const count = big ? 14 : clamp(Math.round(totalXp / 7), 1, 5);
    const value = totalXp / count;
    for (let i = 0; i < count; i++) {
      const a = rand(0, Math.PI * 2);
      const sp = rand(50, 190);
      this.orbs.push({
        x: x + rand(-8, 8),
        y: y + rand(-8, 8),
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        value,
        age: 0,
        magnetSpeed: 0,
        big,
        size: big ? rand(1.2, 1.7) : rand(0.85, 1.15),
        seed: rand(0, 10),
      });
    }
  }

  updateOrbs(dt) {
    const p = this.player;
    if (!p) return;
    const orbs = this.orbs;
    for (let i = orbs.length - 1; i >= 0; i--) {
      const o = orbs[i];
      o.age += dt;
      const dx = p.x - o.x;
      const dy = p.y - o.y;
      const d = Math.hypot(dx, dy) || 1;
      const magnetR = GAME.orbMagnetRadius + (o.big ? 70 : 0);
      const magnet = !p.dead && (o.age > GAME.orbAutoCollectAfter || d < magnetR);

      if (magnet) {
        o.magnetSpeed = Math.min(GAME.orbMaxSpeed, (o.magnetSpeed || 120) + 1500 * dt);
        const step = Math.min(d, o.magnetSpeed * dt);
        o.x += (dx / d) * step;
        o.y += (dy / d) * step;
        o.vx = 0;
        o.vy = 0;
        if (d <= p.radius * 0.6 + 13) {
          p.gainXp(o.value, this);
          this.audio.play('pickup');
          this.effects.burst(p.x, p.y, {
            count: o.big ? 5 : 2,
            colors: o.big ? ['#fef3c7', '#fbbf24', '#ffffff'] : ['#a7f3d0', '#6ee7b7'],
            speed: [25, 100],
            life: [0.2, 0.4],
            size: [1.5, 3],
            type: 'ember',
          });
          orbs.splice(i, 1);
        }
      } else {
        o.x += o.vx * dt;
        o.y += o.vy * dt;
        const decay = Math.exp(-3.4 * dt);
        o.vx *= decay;
        o.vy *= decay;
        o.x = clamp(o.x, BOUNDS.minX + 24, BOUNDS.maxX - 24);
        o.y = clamp(o.y, BOUNDS.minY + 24, BOUNDS.maxY - 24);
      }
    }
  }

  // ============================================================ АТМОСФЕРА
  spawnAmbient(dt) {
    this.ambientTimer -= dt;
    if (this.ambientTimer > 0) return;
    this.ambientTimer = rand(0.07, 0.2);

    const cam = this.camera;
    const viewW = cam.cssW / cam.zoom;
    const viewH = cam.cssH / cam.zoom;
    const x = cam.x + rand(-0.55, 0.55) * viewW;
    const y = cam.y + rand(-0.55, 0.55) * viewH;
    const colors = ['#f59e0b', '#a78bfa', '#5eead4', '#fb7185', '#c4b5fd'];
    const menuLike = this.state !== 'playing';
    const life = rand(menuLike ? 2.5 : 1.8, menuLike ? 5.5 : 4.2);

    this.effects.addParticle({
      type: 'ember',
      x,
      y,
      vx: rand(-14, 14),
      vy: rand(-28, -8),
      life,
      maxLife: life,
      size: rand(1.1, 2.6),
      color: colors[Math.floor(Math.random() * colors.length)],
      drag: 0.12,
      gravity: -3,
    });
  }
}
