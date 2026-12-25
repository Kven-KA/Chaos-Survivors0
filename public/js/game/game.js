// Game — центральный оркестратор: состояния (меню, выбор класса, игра,
// пауза, улучшение, победа, поражение), камера, поток волн, орбы опыта.

import { GAME, WORLD, BOUNDS, MAGE_SPECS } from './config.js';
import { clamp, rand, formatTime } from '../core/utils.js';
import { Input } from '../core/input.js';
import { AudioSystem } from '../core/audio.js';
import { Player } from '../entities/player.js';
import { Enemy } from '../entities/enemy.js';
import { Boss } from '../entities/boss.js';
import { resetEnemyIds } from '../entities/enemyBase.js';
import { CLASSES, normalizeMode } from '../entities/classes.js';
import { CombatSystem } from './combat.js';
import { ChaosManager } from './chaos.js';
import { isDirectorMode, sanitizeDirectorPrompt, buildFallbackResult } from './director.js';
import { WaveManager, WAVES, getWaveBannerTitles, FINAL_WAVE } from './waves.js';
import { rollUpgradeChoices, getUpgradeSummary } from './upgrades.js';
import {
  loadClassicRecords,
  saveClassicRecords,
  loadEndlessRecords,
  saveEndlessRecords,
  updateEndlessRecords,
  loadChaosRecords,
  saveChaosRecords,
  updateChaosRecords,
} from './records.js';
import { Effects } from '../render/effects.js';
import { Renderer } from '../render/renderer.js';
import { UI } from '../ui/ui.js';
import { NetworkClient } from '../net/socketClient.js';

function isEndlessState(game) {
  return game.mode === 'endless' || (game.mode === 'chaos' && game.endless === true);
}

export class Game {
  constructor(canvas) {
    this.canvas = canvas;

    this.audio = new AudioSystem();
    this.input = new Input(this);
    this.effects = new Effects();
    this.combat = new CombatSystem(this);
    this.waves = new WaveManager(this);
    this.chaos = new ChaosManager();
    this.chaosProvider = async (context) => {
      if (typeof fetch !== 'function') throw new Error('fetch unavailable');
      const res = await fetch('/api/chaos/event', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(context || {}),
      });
      if (!res.ok) throw new Error(`Chaos AI HTTP ${res.status}`);
      const data = await res.json();
      if (!data || data.ok !== true || !data.event) throw new Error('Chaos AI bad response');
      return data.event;
    };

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
    this.endless = false;
    this.classId = 'archer';
    this.director = { runId: null, state: null, result: null, error: null, submitted: false };
    this._directorActive = false;
    this._directorToken = 0;
    this.mageSpec = null;
    this.player = null;
    this.enemies = [];
    this.orbs = [];
    this.boss = null;
    this.allies = [];
    this.coopMul = 1;
    this.coopDmgMul = 1;
    this.net = null;
    this.isNetGuest = false;
    this._netTick = 0;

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
    this.chaosRecords = loadChaosRecords();
    this.chaosEventsSurvived = 0;

    this.renderer = new Renderer(this, canvas);
    this.ui = new UI(this);
    this.input.attach(canvas);

    this.netClient = new NetworkClient();
    this._bindNetwork();
    this.ui.netClient = this.netClient;
    this.ui.bindNetwork();

    this.input.reset();
    this.ui.showScreen('menu');
    this.ui.setHudVisible(false);
    this.ui.updateSoundButtons(this.audio.enabled);
    this.ui.updateVolumeControls(this.audio.getVolume());
    this.ui.updateMenuRecords(this.records, this.endlessRecords, this.chaosRecords);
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
        if (this.isNetGuest) this.updateNetworkGuest(dt);
        else this.update(dt);
        break;

      case 'menu':
      case 'classSelect':
      case 'mageSpec':
      case 'lobby':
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
            const stats = this.getRunStats();
            if (this.net) {
              this.net.sendResult?.('defeat', stats);
              this.ui.showNetworkResult('defeat', stats);
            } else {
              this.ui.showDefeat(stats);
            }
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
    if (this.chaos) this.chaos.reset();
    resetEnemyIds();

    this.enemies = [];
    this.orbs = [];
    this.boss = null;
    this.player = null;
    this.allies = [];
    this.coopMul = 1;
    this.coopDmgMul = 1;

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
    this.chaosEventsSurvived = 0;
    this.mageSpec = null;
    this._directorActive = false;
    this._directorToken = (this._directorToken || 0) + 1;
    this.director = { runId: null, state: null, result: null, error: null, submitted: false };
    this.ui?.hideDirectorPrompt?.(true);
  }

  setMode(mode) {
    this.mode = normalizeMode(mode);
    if (this.mode !== 'chaos') this.endless = false;
    if (this.ui) this.ui.updateModeSelection(this.mode);
  }

  // Endless-флаг поверх Chaos Mode (AI Chaos Director). Для остальных режимов
  // игнорируется, чтобы не менять Classic и обычный Endless.
  setEndless(value) {
    this.endless = !!value && this.mode === 'chaos';
    if (this.ui) this.ui.updateModeSelection(this.mode);
    return this.endless;
  }

  isDirectorRun() {
    return isDirectorMode(this.mode, this.endless);
  }

  isEndlessRun() {
    return isEndlessState(this);
  }

  startRun(classId, mode = this.mode, opts = {}) {
    if (!CLASSES[classId]) classId = 'archer';
    const normalizedMode = normalizeMode(mode);
    const chosenElement = opts && MAGE_SPECS.includes(opts.element) ? opts.element : null;
    // Маг перед стартом забега выбирает стихию на отдельном экране
    // (в сетевой игре используется безопасная стихия по умолчанию — огонь).
    if (classId === 'mage' && !(opts && opts.skipSpec)) {
      this.openMageSpec(classId, normalizedMode);
      return;
    }
    this.mode = normalizedMode;
    this.disconnectNetwork?.();
    this.isNetGuest = false;
    this.net = null;
    this.resetRun();
    this.classId = classId;

    this.player = new Player(classId, WORLD.w / 2, WORLD.h / 2, this.mode);
    if (classId === 'mage') {
      this.mageSpec = chosenElement || this.mageSpec || 'fire';
      this.player.setMageElement(this.mageSpec);
    } else {
      this.mageSpec = null;
    }
    this.camera.x = this.player.x;
    this.camera.y = this.player.y;

    this.audio.unlock();
    this.input.reset();
    this._camInit = false;
    this._camSnap = true;

    this.ui.showScreen(null);
    this.ui.setHudVisible(true);
    this.ui.hidePause();
    this.ui.hideUpgrade();
    this.ui.hideNetworkResult?.();
    this.ui.updateClassTheme(classId);

    if (this.isDirectorRun() && !opts.noDirector) {
      // Solo Chaos Mode + Endless: идея игрока уходит на сервер, бой стартует
      // после канонического результата Director (или fallback).
      this.chaos.setProvider(null);
      this.state = 'director';
      this.startSoloDirector();
      return;
    }

    this.state = 'playing';
    if (this.mode === 'chaos' && this.chaosProvider) {
      this.chaos.setProvider((ctx) => this.chaosProvider(ctx, this));
    }

    this.startWave(1);
  }

  // Экран выбора стихии мага (Fire / Electric / Earth).
  openMageSpec(classId = 'mage', mode = this.mode) {
    if (!CLASSES[classId]) classId = 'archer';
    this.mode = normalizeMode(mode);
    this.disconnectNetwork?.();
    this.isNetGuest = false;
    this.net = null;
    this.resetRun();
    this.classId = classId;
    this.state = 'mageSpec';
    this.audio.unlock();
    this.audio.play('click');
    this.input.reset();
    this.ui.clearBanner();
    this.ui.hidePause?.();
    this.ui.hideUpgrade?.();
    this.ui.hideNetworkResult?.();
    this.ui.setHudVisible(false);
    this.ui.showScreen('mageSpec');
  }

  chooseMageElement(element) {
    if (this.state !== 'mageSpec') return false;
    if (!MAGE_SPECS.includes(element)) return false;
    this.mageSpec = element;
    this.audio.unlock();
    this.audio.play('select');
    this.startRun('mage', this.mode, { skipSpec: true, element });
    return true;
  }

  toMenu() {
    if (isEndlessState(this) && this.player) this.recordEndlessRun();
    this.disconnectNetwork?.();
    this.isNetGuest = false;
    this.net = null;
    this.input.reset();
    this.audio.play('click');
    this.resetRun();
    this.state = 'menu';
    this.player = null;
    this.ui.hidePause();
    this.ui.hideUpgrade();
    this.ui.clearBanner();
    this.ui.hideNetworkResult?.();
    this.ui.setHudVisible(false);
    this.ui.showScreen('menu');
    this.ui.updateMenuRecords(this.records, this.endlessRecords, this.chaosRecords);
  }

  openLobby() {
    this.audio.unlock();
    this.input.reset();
    this.state = 'lobby';
    this.net = null;
    this.isNetGuest = false;
    this.ui.clearBanner();
    this.ui.setHudVisible(false);
    this.ui.showScreen('lobby');
    this.ui.renderLobby(this.netClient?.room || null);
  }

  returnToLobby() {
    this.net = null;
    this.isNetGuest = false;
    this.input.reset();
    this.resetRun();
    this.state = 'lobby';
    this.ui.hideNetworkResult();
    this.ui.setHudVisible(false);
    this.ui.clearBanner();
    this.ui.showScreen('lobby');
    this.ui.renderLobby(this.netClient?.room || null);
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

  setVolume(value) {
    const vol = this.audio.setVolume(value);
    this.ui.updateVolumeControls(vol);
    return vol;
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
    if (this.state === 'mageSpec') {
      if (e.code === 'Digit1' || e.code === 'Numpad1') this.chooseMageElement('fire');
      else if (e.code === 'Digit2' || e.code === 'Numpad2') this.chooseMageElement('electric');
      else if (e.code === 'Digit3' || e.code === 'Numpad3') this.chooseMageElement('earth');
    }
  }

  // ============================================================ ВОЛНЫ
  startWave(n) {
    const def = this.waves.startWave(n, isEndlessState(this));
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
    if (isEndlessState(this)) this.recordEndlessRun();

    if (!isEndlessState(this) && wave >= FINAL_WAVE) {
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

    if (this.net) {
      this.net.sendResult?.('victory', stats);
      this.ui.showNetworkResult('victory', stats);
    } else {
      this.ui.showVictory(stats);
    }
  }

  onChaosEvent(event, phase) {
    if (phase !== 'end' || !event) return;
    this.chaosEventsSurvived += 1;
    const next = updateChaosRecords(this.chaosRecords, {
      eventsSurvived: this.chaosEventsSurvived,
      wave: this.wave,
    });
    this.chaosRecords = next;
    saveChaosRecords(next);
    this.ui?.updateMenuRecords?.(this.records, this.endlessRecords, this.chaosRecords);
  }

  onPlayerDeath() {
    if (this.state !== 'playing') return;
    if (isEndlessState(this)) this.recordEndlessRun();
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
    if (isEndlessState(this) && this.player) {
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
      chaosEventsSurvived: this.chaosEventsSurvived,
      chaosRecords: this.chaosRecords ? { ...this.chaosRecords } : null,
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

  // ============================================================ ИГРОКИ / ЦЕЛИ
  getPlayers() {
    const list = [];
    if (this.player && !this.player.dead) list.push(this.player);
    if (Array.isArray(this.allies)) {
      for (const a of this.allies) if (a && !a.dead) list.push(a);
    }
    return list;
  }

  getTarget(source) {
    const list = this.getPlayers();
    if (!list.length) return this.player;
    if (!source || !Number.isFinite(source.x)) return list[0];
    let best = this.player || list[0];
    let bestD = Infinity;
    for (const p of list) {
      const d = (p.x - source.x) ** 2 + (p.y - source.y) ** 2;
      if (d < bestD) {
        bestD = d;
        best = p;
      }
    }
    return best;
  }

  // ---------------------------------------------------------------- модификаторы Chaos
  damageMultiplier() {
    return this.mode === 'chaos' && this.chaos ? this.chaos.activeModifier('playerDamageMul', 1) : 1;
  }

  playerSpeedMultiplier() {
    return this.mode === 'chaos' && this.chaos ? this.chaos.activeModifier('playerSpeedMul', 1) : 1;
  }

  playerAttackSpeedMultiplier() {
    return this.mode === 'chaos' && this.chaos ? this.chaos.activeModifier('playerAttackSpeedMul', 1) : 1;
  }

  enemySpeedMultiplier() {
    return this.mode === 'chaos' && this.chaos ? this.chaos.activeModifier('enemySpeedMul', 1) : 1;
  }

  enemyDamageMultiplier() {
    return this.mode === 'chaos' && this.chaos ? this.chaos.activeModifier('enemyDamageMul', 1) : 1;
  }

  spawnIntervalMultiplier() {
    return this.mode === 'chaos' && this.chaos ? this.chaos.activeModifier('spawnIntervalMul', 1) : 1;
  }

  xpMultiplier() {
    return this.mode === 'chaos' && this.chaos ? this.chaos.activeModifier('xpMul', 1) : 1;
  }

  enemyHpMultiplier() {
    return this.mode === 'chaos' && this.chaos ? this.chaos.activeModifier('enemyHpMul', 1) : 1;
  }

  onAllyDeath(ally) {
    if (!ally || ally.dead !== true) return;
    ally.respawnTimer = 6;
    this.effects.text(ally.x, ally.y - 34, 'Союзник пал', { color: '#fca5a5', size: 16, life: 1.1 });
  }

  updateAllies(dt) {
    if (!Array.isArray(this.allies) || !this.allies.length) return;
    for (const a of this.allies) {
      if (!a) continue;
      if (a.dead) {
        a.respawnTimer = (a.respawnTimer || 0) - dt;
        if (a.respawnTimer <= 0 && this.player && !this.player.dead) {
          a.dead = false;
          a.hp = Math.max(1, Math.round(a.maxHp * 0.5));
          a.x = clamp(this.player.x + rand(-40, 40), BOUNDS.minX + a.radius, BOUNDS.maxX - a.radius);
          a.y = clamp(this.player.y + rand(-40, 40), BOUNDS.minY + a.radius, BOUNDS.maxY - a.radius);
          a.iframes = 2;
          this.effects.ring(a.x, a.y, { startRadius: 12, endRadius: 110, life: 0.6, width: 6, color: '110, 231, 183' });
          this.effects.text(a.x, a.y - 36, 'Возвращение!', { color: '#86efac', size: 16, life: 1 });
        }
        continue;
      }
      a.update(dt, this);
    }
  }

  // ============================================================ ОСНОВНОЕ ОБНОВЛЕНИЕ
  update(dt) {
    this.time += dt;

    // Игрок
    this.player.update(dt, this);
    if (this.state !== 'playing') return;

    // Союзники (кооператив)
    this.updateAllies(dt);
    if (this.state !== 'playing') return;

    // Chaos Mode: события-модификаторы и метеоритные удары
    if (this.mode === 'chaos' && this.chaos) {
      this.chaos.update(dt, this);
      if (this.state !== 'playing') return;
    }

    // Волны и появление врагов
    this.waves.update(dt, this);

    // Враги и боссы
    const enemies = this.enemies;
    const chaosSpeed = this.enemySpeedMultiplier();
    const chaosDmg = this.enemyDamageMultiplier();
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (e.dead) continue;
      // Модификаторы Chaos применяются и к уже живущим врагам, и снимаются
      // автоматически при завершении события (базовые значения сохранены).
      if (e._baseSpeed === undefined) e._baseSpeed = e.speed;
      if (e._baseDamage === undefined) {
        e._baseDamage = e.damage;
        if (Number.isFinite(e.touchDamage)) e._baseTouch = e.touchDamage;
        if (e.isBoss) e._baseDmgMul = e.dmgMul || 1;
      }
      e.speed = e._baseSpeed * chaosSpeed;
      e.damage = e._baseDamage * chaosDmg;
      if (e.isBoss && Number.isFinite(e._baseTouch)) e.touchDamage = e._baseTouch * chaosDmg;
      if (e.isBoss) e.dmgMul = (e._baseDmgMul || 1) * chaosDmg;
      e.update(dt, this);
    }
    if (this.state !== 'playing') return;

    // Снаряды
    this.combat.update(dt, this);
    if (this.state !== 'playing') return;

    // Орбы опыта
    this.updateOrbs(dt);

    // Мягкое расталкивание игроков с врагами
    this.resolvePlayerOverlap();

    // Чистим мёртвых
    if (this.enemies.some((e) => e.dead)) {
      this.enemies = this.enemies.filter((e) => !e.dead);
    }

    // Сетевые снимки (хост -> сервер -> гости)
    if (this.net) this.networkHostTick(dt);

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

    const inMenu = this.state === 'menu' || this.state === 'classSelect' || this.state === 'mageSpec' || !this.player;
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
    const hpChaos = Math.max(0.4, Math.min(2, this.enemyHpMultiplier()));
    const xpChaos = Math.max(0.4, Math.min(2.5, this.xpMultiplier()));
    const enemy = new Enemy(kind, {
      x: pos.x,
      y: pos.y,
      facing,
      wave: this.wave,
      hpMul: def.hpMul * hpChaos * (this.coopMul || 1),
      dmgMul: def.dmgMul * (this.coopDmgMul || 1),
      speedMul: def.speedMul,
      xpMul: (def.xpMul ?? 1) * xpChaos,
    });
    enemy.coopHp = this.coopMul || 1;
    this.enemies.push(enemy);

    const palette = {
      flyer: { ring: '190, 110, 255', colors: ['#c084fc', '#7c3aed', '#f0abfc'] },
      runner: { ring: '244, 114, 182', colors: ['#f472b6', '#be185d', '#fbcfe8'] },
      brute: { ring: '249, 115, 22', colors: ['#fb923c', '#9a3412', '#fed7aa'] },
      caster: { ring: '56, 189, 248', colors: ['#38bdf8', '#1d4ed8', '#bae6fd'] },
      support: { ring: '250, 204, 21', colors: ['#facc15', '#a16207', '#fef9c3'] },
      elite: { ring: '239, 68, 68', colors: ['#ef4444', '#7f1d1d', '#fecaca', '#fbbf24'] },
      ground: { ring: '140, 200, 120', colors: ['#7f9a6a', '#3f5238', '#b7c9a0'] },
    }[kind] || { ring: '140, 200, 120', colors: ['#7f9a6a', '#3f5238', '#b7c9a0'] };
    const flyer = kind === 'flyer';
    this.effects.ring(pos.x, pos.y - (flyer ? 20 : 0), {
      startRadius: 6,
      endRadius: kind === 'elite' ? 64 : 44,
      life: 0.38,
      width: 3,
      color: palette.ring,
    });
    this.effects.burst(pos.x, pos.y, {
      count: kind === 'elite' ? 14 : 7,
      colors: palette.colors,
      speed: [30, kind === 'elite' ? 190 : 130],
      life: [0.3, 0.55],
      size: [2, 4.5],
      type: 'ember',
    });
    return enemy;
  }

  spawnBoss(bossId, def) {
    const pos = this.findSpawnPoint(360, 160);
    const facing = Math.atan2(this.player.y - pos.y, this.player.x - pos.x);
    const hpChaos = Math.max(0.4, Math.min(2, this.enemyHpMultiplier()));
    const xpChaos = Math.max(0.4, Math.min(2.5, this.xpMultiplier()));
    const boss = new Boss(bossId, {
      x: pos.x,
      y: pos.y,
      facing,
      dmgMul: def.dmgMul,
      hpMul: (def.bossHpMul ?? 1) * hpChaos * (this.coopMul || 1),
      xpMul: (def.xpMul ?? 1) * xpChaos,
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
    const xpChaos = Math.max(0.4, Math.min(2.5, this.xpMultiplier()));
    const enemy = new Enemy(type, {
      x,
      y,
      facing,
      wave: this.wave,
      hpMul: def.hpMul * 0.72,
      dmgMul: def.dmgMul,
      speedMul: def.speedMul,
      xpMul: (def.xpMul ?? 1) * 0.5 * xpChaos,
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
      const isChaos = enemy.bossId === 'chaoslord';
      const isWeaver = enemy.bossId === 'weaver';
      const rgb = isChaos ? '196, 104, 255' : isWeaver ? '168, 85, 247' : '255, 96, 56';
      this.audio.play('bossDeath');
      this.effects.shake(22);
      this.effects.flash(isChaos ? '180, 80, 255' : isWeaver ? '150, 80, 240' : '255, 90, 50', 0.35, 2.4);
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

      if (enemy.bossId === 'chaoslord' && !isEndlessState(this)) {
        this.scheduleVictory();
      }
    } else {
      this.audio.play('kill');
      const palettes = {
        flyer: ['#c084fc', '#7c3aed', '#f0abfc', '#e9d5ff'],
        runner: ['#f472b6', '#be185d', '#fbcfe8', '#ffffff'],
        brute: ['#fb923c', '#9a3412', '#fed7aa', '#fde68a'],
        caster: ['#38bdf8', '#1d4ed8', '#bae6fd', '#ffffff'],
        support: ['#facc15', '#a16207', '#fef9c3', '#ffffff'],
        elite: ['#ef4444', '#7f1d1d', '#fecaca', '#fbbf24', '#ffffff'],
      };
      const colors = palettes[enemy.kind] || ['#8fa87a', '#4d5c46', '#c9b68c', '#e7dcc0'];
      this.effects.burst(enemy.x, enemy.y, {
        count: enemy.kind === 'elite' ? 26 : 13,
        colors,
        speed: [50, enemy.kind === 'elite' ? 360 : 260],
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
      const ringRgb =
        enemy.kind === 'flyer'
          ? '190, 110, 255'
          : enemy.kind === 'elite'
            ? '239, 68, 68'
            : enemy.kind === 'runner'
              ? '244, 114, 182'
              : enemy.kind === 'brute'
                ? '249, 115, 22'
                : enemy.kind === 'caster'
                  ? '56, 189, 248'
                  : enemy.kind === 'support'
                    ? '250, 204, 21'
                    : '160, 170, 130';
      this.effects.ring(enemy.x, enemy.y, {
        startRadius: 6,
        endRadius: enemy.kind === 'elite' ? 70 : enemy.kind === 'flyer' ? 40 : 34,
        life: 0.3,
        width: enemy.kind === 'elite' ? 5 : 3,
        color: ringRgb,
      });
    }

    // Вампиризм / жажда боя: лечит любого героя с этим свойством.
    // Сила лечения применяется внутри p.heal() один раз.
    if (!isBoss && p && !p.dead && Number.isFinite(p.lifesteal) && p.lifesteal > 0) {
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

  // ============================================================ СЕТЕВАЯ ИГРА
  // Хост авторитетно симулирует мир и рассылает снимки; гости отправляют ввод
  // и отрисовывают зеркало состояния.
  _bindNetwork() {
    const nc = this.netClient;
    if (!nc || typeof nc.on !== 'function') return;

    nc.on('input', (payload) => {
      if (!payload || this.state !== 'playing' || this.isNetGuest) return;
      this.applyNetInput(payload.playerId, payload.input);
    });

    nc.on('snapshot', (snap) => {
      if (this.isNetGuest && this.state === 'playing') this.applyNetSnapshot(snap);
    });

    nc.on('gameStart', (payload) => {
      const room = payload?.room || nc.room;
      if (!room || !Array.isArray(room.players)) return;
      if (nc.id && room.hostId === nc.id) this.startNetworkHost(room, nc, payload?.director || null);
      else this.startNetworkGuest(room, nc, payload?.director || null);
    });

    nc.on('directorUpdate', (payload) => this.handleDirectorUpdate(payload));
    nc.on('directorResult', (payload) => this.handleDirectorResult(payload));

    nc.on('connection', (info) => {
      if (info?.connected === false && this.state === 'director' && this._directorActive && !this.net) {
        // Solo-забег Director не должен зависать на экране ввода при обрыве
        // связи: сразу переходим к детерминированному локальному fallback.
        this.directorLocalFallback('network_unavailable', this._directorToken);
      }
    });

    nc.on('result', (payload) => {
      if (!payload) return;
      if (this.state === 'playing' || this.state === 'paused' || this.state === 'upgrade') {
        this.handleNetworkResult(payload.result, payload.stats);
      }
    });

    nc.on('gameAbort', (payload) => {
      this.handleNetworkAbort(payload || {});
    });

    nc.on('playerLeft', (payload) => {
      if (this.state === 'playing' && !this.isNetGuest) {
        this.syncNetworkRoom(payload?.room || nc.room);
      }
    });

    nc.on('room', (info) => {
      if (!info) return;
      const reason = info.reason;
      if (reason === 'disconnected' || reason === 'reconnect') {
        if (
          this.net &&
          (this.state === 'playing' || this.state === 'paused' || this.state === 'upgrade' || this.state === 'director')
        ) {
          this.handleNetworkAbort({
            reason: reason === 'reconnect' ? 'reconnect' : 'disconnected',
            message:
              reason === 'reconnect'
                ? 'Соединение восстановлено, но комната потеряна. Вернитесь в лобби.'
                : 'Связь с сервером потеряна.',
            room: null,
          });
        }
        if (this.state === 'lobby') this.ui.setLobbyStatus?.('Соединение потеряно', true);
        return;
      }
      if (info.room && this.state === 'playing' && !this.isNetGuest) {
        this.syncNetworkRoom(info.room);
      }
      if (this.state === 'lobby') this.ui.renderLobby(info.room);
    });
  }

  disconnectNetwork() {
    this.net = null;
    this.isNetGuest = false;
    const nc = this.netClient;
    if (!nc) return;
    try {
      if (nc.inRoom) nc.leaveRoom()?.catch?.(() => {});
      nc.disconnect();
    } catch {
      /* сеть может быть недоступна */
    }
  }

  // ============================================================ AI CHAOS DIRECTOR
  async startSoloDirector() {
    const token = this._directorToken;
    const nc = this.netClient;
    this.director = {
      runId: null,
      state: { state: 'connecting', participants: [], promptMaxLength: 500, waitMs: 12000 },
      result: null,
      error: null,
      submitted: false,
    };
    this.ui.showDirectorPrompt?.(this.director.state, { solo: true, connecting: true });
    if (!nc || typeof nc.startDirector !== 'function' || !nc.available) {
      this.directorLocalFallback('network_unavailable', token);
      return;
    }
    try {
      const run = await nc.startDirector({ mode: 'chaos', endless: true, name: 'Выживший' });
      if (token !== this._directorToken || this.state !== 'director') return;
      this.director.runId = run.runId;
      this.director.state = run;
      this._directorActive = true;
      this.ui.updateDirectorPrompt?.(run, { isHost: true });
    } catch (err) {
      if (token !== this._directorToken) return;
      this.directorLocalFallback(err?.code || 'network_unavailable', token);
    }
  }

  handleDirectorUpdate(payload) {
    const run = payload?.run;
    if (!run || !this.director.runId || payload.runId !== this.director.runId) return;
    this.director.state = run;
    this.ui.updateDirectorPrompt?.(run, {});
  }

  handleDirectorResult(payload) {
    const result = payload?.result;
    if (!result || !payload.runId || payload.runId !== this.director.runId) return;
    if (this.director.result && this.director.result.runId === payload.runId) return;
    this.director.result = result;
    this.director.state = {
      ...(this.director.state || {}),
      runId: this.director.runId,
      state: result.aiGenerated ? 'ready' : 'fallback',
      result,
    };
    this._directorActive = false;
    this.chaos.setProvider?.(null);
    const ev = this.chaos.setDirectorResult?.(result) || null;
    this.ui.hideDirectorPrompt?.(false);
    this.ui.onDirectorResult?.(result, ev);
    if (this.state === 'director') {
      this.state = 'playing';
      this.input.reset();
      if (!this.isNetGuest) this.startWave(1);
      this.ui.showBanner?.(
        result.aiGenerated ? 'AI CHAOS DIRECTOR' : 'ЗАПАСНОЙ ХАОС',
        `${result.title}: ${result.description}`,
        'chaos'
      );
    }
  }

  async submitDirectorPrompt(raw) {
    if (this.director.result) return { ok: false, error: 'run_processed', message: 'Забег уже обработан' };
    if (!this.director.runId) return { ok: false, error: 'no_run', message: 'Забег ещё не готов' };
    if (this.director.submitted) return { ok: false, error: 'already_submitted', message: 'Идея уже отправлена' };
    const clean = sanitizeDirectorPrompt(raw);
    if (!clean.ok) {
      const messages = {
        bad_prompt: 'Идея должна быть текстом',
        prompt_empty: 'Введите идею для Хаоса',
        prompt_too_long: 'Идея слишком длинная (максимум 500 символов)',
        prompt_control_chars: 'Идея содержит недопустимые символы',
        prompt_rejected: 'Идея содержит подозрительные инструкции или разметку',
      };
      return { ok: false, error: clean.error, message: messages[clean.error] || 'Некорректная идея' };
    }
    const nc = this.netClient;
    if (!nc || typeof nc.submitDirectorIdea !== 'function') {
      return { ok: false, error: 'network_unavailable', message: 'Нет связи с сервером' };
    }
    try {
      const updated = await nc.submitDirectorIdea(this.director.runId, clean.prompt);
      if (!updated || updated.runId !== this.director.runId) return { ok: true, stale: true };
      this.director.state = updated;
      this.director.submitted = true;
      this.ui.updateDirectorPrompt?.(updated, { submitted: true });
      return { ok: true };
    } catch (err) {
      if (err?.code === 'already_submitted') this.director.submitted = true;
      return {
        ok: false,
        error: err?.code || 'submit_failed',
        message: err?.message || 'Не удалось отправить идею',
      };
    }
  }

  directorLocalFallback(reason, token) {
    if (token !== undefined && token !== this._directorToken) return;
    const raw = this.ui?.getDirectorPrompt?.() || '';
    const clean = sanitizeDirectorPrompt(raw);
    const result = buildFallbackResult(clean.ok ? [clean.prompt] : [], reason || 'network_unavailable');
    result.runId = `local_${Date.now().toString(36)}`;
    this.director.runId = result.runId;
    this.director.result = result;
    this.director.error = reason || 'network_unavailable';
    this._directorActive = false;
    this.chaos.setProvider?.(null);
    const ev = this.chaos.setDirectorResult?.(result) || null;
    this.ui.hideDirectorPrompt?.(true);
    this.ui.onDirectorResult?.(result, ev);
    this.ui.showBanner?.('ЗАПАСНОЙ ХАОС', `${result.title}: ${result.description}`, 'chaos');
    if (this.state === 'director') {
      this.state = 'playing';
      this.input.reset();
      if (!this.isNetGuest) this.startWave(Math.max(1, this.wave || 1));
    }
  }

  startNetworkHost(room, session, directorRun = null) {
    const me = room.players.find((p) => p.id === session.id) || room.players[0];
    const mode = normalizeMode(room.mode);
    const directorMode = isDirectorMode(mode, room.endless);
    const classId = CLASSES[me?.classId] ? me.classId : 'archer';
    this.mode = mode;
    this.classId = classId;
    this.resetRun();
    this.net = session;
    this.isNetGuest = false;

    const players = room.players.slice(0, 4);
    const n = Math.max(1, players.length);
    this.coopMul = 1 + 0.35 * (n - 1);
    this.coopDmgMul = 1 + 0.12 * (n - 1);
    const cx = WORLD.w / 2;
    const cy = WORLD.h / 2;
    players.forEach((rp, i) => {
      const a = (i / n) * Math.PI * 2 - Math.PI / 2;
      const px = cx + Math.cos(a) * (players.length > 1 ? 48 : 0);
      const py = cy + Math.sin(a) * (players.length > 1 ? 48 : 0);
      const rpClass = CLASSES[rp.classId] ? rp.classId : 'archer';
      const pl = new Player(rpClass, px, py, mode);
      // Сетевая игра не меняет протокол: маг в кооперативе получает
      // безопасную стихию по умолчанию (огонь) без отдельного экрана выбора.
      if (pl.isMage) pl.setMageElement('fire');
      pl.netId = rp.id;
      pl.ownerId = rp.id;
      if (rp.id === me.id) {
        this.player = pl;
      } else {
        pl.isAlly = true;
        pl.netInput = { x: 0, y: 0, angle: 0, firing: false };
        this.allies.push(pl);
      }
    });
    if (!this.player) {
      this.player = new Player(classId, cx, cy, mode);
      if (this.player.isMage) this.player.setMageElement('fire');
      this.player.netId = me?.id;
      this.player.ownerId = me?.id;
    }
    this.mageSpec = this.player.isMage ? 'fire' : null;
    this.camera.x = this.player.x;
    this.camera.y = this.player.y;
    this.audio.unlock();
    this.input.reset();
    this._camInit = false;
    this._camSnap = true;
    this.endless = !!room.endless && mode === 'chaos';
    this.ui.showScreen(null);
    this.ui.setHudVisible(true);
    this.ui.hidePause();
    this.ui.hideUpgrade();
    this.ui.hideNetworkResult?.();
    this.ui.updateClassTheme(this.player.classId);
    if (directorMode) {
      this.chaos.setProvider(null);
      this._directorActive = true;
      if (directorRun?.runId) {
        this.director.runId = directorRun.runId;
        this.director.state = directorRun;
        this.state = 'director';
        this.ui.showDirectorPrompt?.(directorRun, { isHost: true });
      } else {
        // Сервер не прислал run (несовместимая версия) — не блокируем бой.
        this.state = 'playing';
        this.startWave(1);
      }
      return;
    }
    this.state = 'playing';
    if (mode === 'chaos' && this.chaosProvider) {
      this.chaos.setProvider((ctx) => this.chaosProvider(ctx, this));
    }
    this.startWave(1);
  }

  startNetworkGuest(room, session, directorRun = null) {
    const me = room.players.find((p) => p.id === session.id);
    const mode = normalizeMode(room.mode);
    const directorMode = isDirectorMode(mode, room.endless);
    const classId = CLASSES[me?.classId] ? me.classId : 'archer';
    this.mode = mode;
    this.classId = classId;
    this.resetRun();
    this.net = session;
    this.isNetGuest = true;
    this.mageSpec = classId === 'mage' ? 'fire' : null;
    this.player = this.createGuestProxy(me?.id || 'guest', classId);
    this.camera.x = this.player.x;
    this.camera.y = this.player.y;
    this._camInit = false;
    this._camSnap = true;
    this.time = 0;
    this.wave = 1;
    this.audio.unlock();
    this.input.reset();
    this.endless = !!room.endless && mode === 'chaos';
    this.ui.showScreen(null);
    this.ui.setHudVisible(true);
    this.ui.hidePause();
    this.ui.hideUpgrade();
    this.ui.hideNetworkResult?.();
    this.ui.updateClassTheme(classId);
    if (directorMode) {
      this._directorActive = true;
      if (directorRun?.runId) {
        this.director.runId = directorRun.runId;
        this.director.state = directorRun;
        this.state = 'director';
        this.ui.showDirectorPrompt?.(directorRun, { isHost: false });
      } else {
        this.state = 'playing';
        this.ui.showBanner('СЕТЕВАЯ ИГРА', 'Вы подключились к комнате. Удачи!', 'wave');
      }
      return;
    }
    this.state = 'playing';
    this.ui.showBanner('СЕТЕВАЯ ИГРА', 'Вы подключились к комнате. Удачи!', 'wave');
  }

  createGuestProxy(id, classId) {
    const base = (CLASSES[classId] || CLASSES.archer).base;
    const self = this;
    return {
      id,
      netId: id,
      ownerId: id,
      isAlly: true,
      isGuestProxy: true,
      classId,
      x: WORLD.w / 2,
      y: WORLD.h / 2,
      radius: base.radius || 17,
      facing: 0,
      hp: base.maxHp || 120,
      maxHp: base.maxHp || 120,
      xp: 0,
      xpToNext: 55,
      level: 1,
      iframes: 0,
      hurtFlash: 0,
      dead: false,
      attackTimer: 0,
      moving: false,
      movePhase: 0,
      slashAnim: 0,
      slashDuration: 0.26,
      slashArc: base.arc || 2.2,
      moveX: 0,
      moveY: 0,
      getSlashProgress() {
        if (this.slashAnim <= 0) return -1;
        return clamp(1 - this.slashAnim / this.slashDuration, 0, 1);
      },
      get attackCooldown() {
        return 1;
      },
      update() {},
      applySnapshot(d) {
        this.x = d.x;
        this.y = d.y;
        this.hp = d.hp;
        this.maxHp = d.maxHp;
        this.level = d.level;
        this.facing = d.facing;
        this.dead = d.dead;
        this.iframes = d.iframes;
        this.hurtFlash = d.hurtFlash;
        this.attackTimer = d.attackTimer;
        this.slashAnim = d.slashAnim;
        this.moving = d.moving;
        if (Number.isFinite(d.movePhase)) this.movePhase = d.movePhase;
        if (typeof d.classId === 'string') this.classId = d.classId;
      },
      _self: self,
    };
  }

  updateNetworkGuest(dt) {
    this.effects.update(dt);
    const p = this.player;
    if (p) {
      p.iframes = Math.max(0, p.iframes - dt);
      p.hurtFlash = Math.max(0, p.hurtFlash - dt * 4.5);
      p.slashAnim = Math.max(0, p.slashAnim - dt);
      if (p.moving) p.movePhase += dt * 10;
    }
    if (!this.net) return;
    this._netTick += dt;
    if (this._netTick >= 0.05) {
      this._netTick = 0;
      let x = 0;
      let y = 0;
      let angle = p ? p.facing : 0;
      let firing = false;
      try {
        const move = this.input.getMove();
        if (move) {
          x = Number.isFinite(move.x) ? clamp(move.x, -1, 1) : 0;
          y = Number.isFinite(move.y) ? clamp(move.y, -1, 1) : 0;
          if (p && (Math.abs(x) > 0.05 || Math.abs(y) > 0.05)) {
            p.x = clamp(p.x + x * 250 * dt * 3, BOUNDS.minX, BOUNDS.maxX);
            p.y = clamp(p.y + y * 250 * dt * 3, BOUNDS.minY, BOUNDS.maxY);
          }
          p.moving = Math.abs(x) > 0.06 || Math.abs(y) > 0.06;
        }
        const aim = this.input.getAim(p, this.camera);
        if (aim) {
          angle = Number.isFinite(aim.angle) ? aim.angle : angle;
          firing = !!aim.firing;
        }
      } catch {
        /* ввод может быть недоступен */
      }
      this.net.sendInput({ x, y, angle, firing });
    }
  }

  applyNetInput(playerId, input) {
    if (!input || typeof input !== 'object') return;
    const ally = this.allies.find((a) => a.ownerId === playerId);
    if (!ally) return;
    ally.netInput = {
      x: Number.isFinite(input.x) ? clamp(input.x, -1, 1) : 0,
      y: Number.isFinite(input.y) ? clamp(input.y, -1, 1) : 0,
      angle: Number.isFinite(input.angle) ? input.angle : 0,
      firing: !!input.firing,
    };
  }

  networkHostTick(dt) {
    if (!this.net || !this.player) return;
    this._netTick += dt;
    if (this._netTick < 0.05) return;
    this._netTick = 0;
    this.net.sendSnapshot(this.buildNetworkSnapshot());
  }

  buildNetworkSnapshot() {
    const r = (v, d = 1) => {
      const f = 10 ** d;
      return Number.isFinite(v) ? Math.round(v * f) / f : 0;
    };
    const allPlayers = [this.player, ...this.allies].filter(Boolean);
    const snap = {
      t: r(this.time, 2),
      wave: this.wave,
      kills: this.kills,
      state: this.state === 'victory' || this.state === 'defeat' ? this.state : 'playing',
      mode: this.mode,
      bossId: this.boss && !this.boss.dead ? this.boss.bossId : null,
      players: allPlayers.map((p) => [
        p.ownerId || p.netId || 'host',
        r(p.x),
        r(p.y),
        Math.max(0, Math.round(p.hp)),
        Math.round(p.maxHp),
        r(p.facing, 2),
        p.classId,
        p.level,
        p.dead ? 1 : 0,
        r(p.iframes, 2),
        r(p.slashAnim, 2),
        r(p.movePhase, 1),
        Math.max(0, Math.round(p.xp || 0)),
        Math.max(1, Math.round(p.xpToNext || 55)),
        Math.max(0, Math.round(p.shield || 0)),
      ]),
      enemies: this.enemies
        .filter((e) => !e.dead)
        .slice(0, 60)
        .map((e) => [
          r(e.x),
          r(e.y),
          r(e.radius),
          r(e.facing, 2),
          e.kind,
          e.isBoss ? 1 : 0,
          e.bossId || '',
          Math.max(0, Math.round(e.hp)),
          Math.round(e.maxHp),
          r(e.hover || 0),
          r(e.seed || 0, 1),
          e.phase || 0,
        ]),
      arrows: this.combat.arrows.slice(0, 80).map((a) => [
        a.kind === 'bolt' ? 1 : 0,
        r(a.x),
        r(a.y),
        r(a.angle, 2),
      ]),
      orbs: this.combat.enemyOrbs.slice(0, 96).map((o) => [r(o.x), r(o.y), r(o.vx, 1), r(o.vy, 1), o.rgb || '']),
      event: this.mode === 'chaos' && this.chaos.current ? this.chaos.current.name : null,
      eventPhase: this.mode === 'chaos' && this.chaos.current ? this.chaos.phase : null,
      eventLeft: this.mode === 'chaos' && this.chaos.current ? r(this.chaos.timeLeft, 1) : 0,
      stats: this.getRunStats(),
    };
    return snap;
  }

  applyNetSnapshot(snap) {
    if (!this.isNetGuest || !snap || typeof snap !== 'object') return;
    if (!Array.isArray(snap.players)) return;
    const meId = this.net ? this.net.id : null;
    const p = this.player;
    const meRow = snap.players.find((row) => row[0] === meId) || snap.players[0];
    if (meRow && p) {
      p.classId = meRow[6] || p.classId;
      p.applySnapshot({
        x: meRow[1],
        y: meRow[2],
        hp: meRow[3],
        maxHp: meRow[4],
        facing: meRow[5],
        classId: meRow[6],
        level: meRow[7],
        dead: !!meRow[8],
        iframes: meRow[9],
        slashAnim: meRow[10],
        movePhase: meRow[11],
        attackTimer: 0,
        hurtFlash: 0,
      });
      if (Number.isFinite(meRow[12])) p.xp = meRow[12];
      if (Number.isFinite(meRow[13])) p.xpToNext = meRow[13];
      if (Number.isFinite(meRow[14])) p.shield = meRow[14];
    }

    // Зеркалируем остальных игроков как союзников.
    const incomingAllies = [];
    for (const row of snap.players) {
      if (!Array.isArray(row) || row.length < 8) continue;
      const id = row[0];
      if (!id || id === meId) continue;
      let proxy = this.allies.find((a) => a.ownerId === id);
      if (!proxy) {
        proxy = this.createGuestProxy(id, row[6] || 'archer');
        this.allies.push(proxy);
      }
      proxy.applySnapshot({
        x: row[1],
        y: row[2],
        hp: row[3],
        maxHp: row[4],
        facing: row[5],
        classId: row[6],
        level: row[7],
        dead: !!row[8],
        iframes: row[9],
        slashAnim: row[10],
        movePhase: row[11],
        attackTimer: 0,
        hurtFlash: 0,
      });
      incomingAllies.push(id);
    }
    const idSet = new Set(incomingAllies);
    this.allies = this.allies.filter((a) => idSet.has(a.ownerId));
    const activeEvent = snap.event
      ? {
          id: 'net-event',
          name: String(snap.event),
          description: snap.eventPhase === 'warning' ? 'Предвестник события Хаоса' : 'Событие Хаоса активно',
          icon: '✦',
          color: '192, 132, 252',
          duration: snap.eventLeft || 0,
          warning: snap.eventLeft || 0,
          modifiers: {},
        }
      : null;
    if (activeEvent) {
      this.chaos.phase = snap.eventPhase === 'warning' ? 'warning' : 'active';
      this.chaos.current = activeEvent;
      this.chaos.phaseTimer = snap.eventLeft || 0;
    } else if (this.chaos.current) {
      this.chaos.phase = 'idle';
      this.chaos.current = null;
      this.chaos.phaseTimer = 0;
    }
    if (Number.isFinite(snap.wave)) this.wave = snap.wave;
    if (Number.isFinite(snap.kills)) this.kills = snap.kills;
    if (Number.isFinite(snap.t)) this.time = snap.t;
    const enemyList = Array.isArray(snap.enemies) ? snap.enemies : [];
    this.enemies = enemyList.slice(0, 60).map((row) => ({
      x: row[0],
      y: row[1],
      radius: row[2],
      facing: row[3],
      kind: row[4] || 'ground',
      isBoss: !!row[5],
      bossId: row[6],
      name: row[6] === 'weaver' ? 'Ткач Бездны' : row[6] === 'chaoslord' ? 'Владыка Хаоса' : 'Мясник Бездны',
      title: row[6] === 'chaoslord' ? 'Финальный босс' : 'Мини-босс',
      hp: row[7],
      maxHp: row[8],
      hover: row[9] || 0,
      seed: row[10] || 0,
      phase: row[11] || 1,
      dead: false,
      flash: 0,
    }));
    this.boss = this.enemies.find((e) => e.isBoss) || null;
    const arrows = Array.isArray(snap.arrows) ? snap.arrows : [];
    this.combat.arrows = arrows.slice(0, 80).map((row) => ({
      kind: row[0] ? 'bolt' : 'arrow',
      x: row[1],
      y: row[2],
      angle: row[3],
      vx: Math.cos(row[3]) * 800,
      vy: Math.sin(row[3]) * 800,
    }));
    const orbs = Array.isArray(snap.orbs) ? snap.orbs : [];
    this.combat.enemyOrbs = orbs.slice(0, 96).map((row) => ({
      x: row[0],
      y: row[1],
      vx: row[2],
      vy: row[3],
      rgb: row[4] || '244, 114, 182',
      seed: 0,
    }));
    if (snap.state === 'victory' || snap.state === 'defeat') {
      this.handleNetworkResult(snap.state, snap.stats);
    }
  }

  handleNetworkResult(result, stats) {
    if (this.state === result) return;
    this.state = result;
    this.input.reset();
    this.audio.play(result === 'victory' ? 'victory' : 'defeat');
    this.ui.showNetworkResult(result, stats || this.getRunStats());
  }

  // Обновление состава комнаты (например, гость отключился).
  handleNetworkAbort(payload = {}) {
    const wasPlaying =
      this.state === 'playing' || this.state === 'paused' || this.state === 'upgrade' || this.state === 'director';
    this.net = null;
    this.isNetGuest = false;
    this.input.reset();
    this._directorActive = false;
    this.ui.hideDirectorPrompt?.(true);
    if (wasPlaying) this.resetRun();
    this.state = 'lobby';
    if (payload.result) {
      this.ui.hidePause?.();
      this.ui.hideUpgrade?.();
      this.ui.showNetworkResult(payload.result, payload.stats || this.getRunStats());
      return;
    }
    this.ui.hidePause?.();
    this.ui.hideUpgrade?.();
    this.ui.hideNetworkResult?.();
    this.ui.setHudVisible(false);
    this.ui.clearBanner();
    this.ui.showScreen('lobby');
    const room = payload.room || this.netClient?.room || null;
    this.ui.renderLobby(room);
    if (payload.message) {
      this.ui.setLobbyStatus?.(payload.message, true);
      this.ui.showBanner?.('СЕТЕВАЯ ИГРА', payload.message, 'boss');
    }
  }

  syncNetworkRoom(room) {
    if (!room || !Array.isArray(room.players) || this.isNetGuest) return;
    const ids = new Set(room.players.map((p) => p.id));
    this.allies = this.allies.filter((a) => {
      if (ids.has(a.ownerId)) return true;
      this.effects?.text?.(a.x, a.y - 34, 'Союзник покинул бой', { color: '#fca5a5', size: 15, life: 1.2 });
      return false;
    });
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
