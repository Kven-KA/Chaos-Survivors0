// UI-контроллер: экраны, HUD, баннеры, карточки улучшений, результаты.
// DOM-разметка находится в index.html, стили — в /css/style.css.

import { CLASSES } from '../entities/classes.js';
import { FINAL_WAVE, getUpcomingBoss } from '../game/waves.js';
import { clamp, formatTime, formatNumber } from '../core/utils.js';
import { renderClassPreview } from '../render/sprites.js';

const $ = (id) => document.getElementById(id);
const PANEL_IDS = ['ov-pause', 'ov-upgrade', 'ov-victory', 'ov-defeat'];

function makeEl(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}

export class UI {
  constructor(game) {
    this.game = game;
    this._text = new Map();
    this._scale = new Map();
    this._bannerTimer = null;
    this._bannerFadeTimer = null;
    this._levelTimer = null;
    this._bossVisible = false;
    this._low = false;

    this.els = {
      hud: $('hud'),
      hudClassIcon: $('hud-class-icon'),
      hpFill: $('hp-fill'),
      hpText: $('hp-text'),
      xpFill: $('xp-fill'),
      xpBar: $('xp-bar'),
      xpLevel: $('xp-level'),
      xpText: $('xp-text'),
      hudWave: $('hud-wave'),
      hudObjective: $('hud-objective'),
      hudBossPreview: $('hud-boss-preview'),
      hudTime: $('hud-time'),
      hudKills: $('hud-kills'),
      bossBar: $('boss-bar'),
      bossFill: $('boss-fill'),
      bossName: $('boss-name'),
      bossTitle: $('boss-title'),

      banner: $('banner'),
      bannerTitle: $('banner-title'),
      bannerSub: $('banner-sub'),

      screenMenu: $('screen-menu'),
      screenClass: $('screen-class-select'),
      modalHelp: $('modal-help'),

      ovPause: $('ov-pause'),
      ovUpgrade: $('ov-upgrade'),
      upgradeEyebrow: $('upgrade-eyebrow'),
      upgradeCards: $('upgrade-cards'),

      ovVictory: $('ov-victory'),
      victoryStats: $('victory-stats'),
      victoryUpgrades: $('victory-upgrades'),
      victorySub: $('victory-sub'),
      victoryTitle: $('victory-title'),

      ovDefeat: $('ov-defeat'),
      defeatStats: $('defeat-stats'),
      defeatUpgrades: $('defeat-upgrades'),
      defeatSub: $('defeat-sub'),

      menuRecords: $('menu-records'),
      menuEndlessRecords: $('menu-endless-records'),
      classModeLabel: $('class-mode-label'),
    };

    this.bind();
  }

  // ============================================================ ПРИВЯЗКА СОБЫТИЙ
  bind() {
    const g = this.game;
    const withSound = (fn) => (e) => {
      g.audio.unlock();
      g.audio.play('click');
      fn(e);
    };

    // Главное меню
    $('btn-play').addEventListener(
      'click',
      withSound(() => {
        g.audio.play('select');
        g.openClassSelect();
      })
    );
    $('btn-howto').addEventListener('click', withSound(() => this.openHelp()));

    // Выбор режима (Classic / Endless)
    document.querySelectorAll('[data-select-mode]').forEach((btn) => {
      btn.addEventListener(
        'click',
        withSound(() => {
          g.audio.play('select');
          g.setMode(btn.dataset.selectMode);
        })
      );
    });

    // Выбор класса
    document.querySelectorAll('[data-select-class]').forEach((btn) => {
      btn.addEventListener(
        'click',
        withSound(() => {
          g.audio.play('select');
          g.startRun(btn.dataset.selectClass);
        })
      );
    });
    $('btn-class-back').addEventListener('click', withSound(() => g.toMenu()));

    // Звук (все кнопки)
    ['btn-sound-menu', 'btn-sound-pause', 'btn-sound-hud'].forEach((id) => {
      const el = $(id);
      if (el) el.addEventListener('click', () => g.toggleSound());
    });

    // HUD
    $('btn-pause').addEventListener(
      'click',
      withSound(() => {
        if (g.state === 'playing') g.togglePause(true);
      })
    );

    // Пауза
    $('btn-resume').addEventListener('click', withSound(() => g.resumeFromPause()));
    $('btn-restart-pause').addEventListener(
      'click',
      withSound(() => {
        g.audio.play('select');
        g.startRun(g.classId);
      })
    );
    $('btn-menu-pause').addEventListener('click', withSound(() => g.toMenu()));

    // Победа
    $('btn-victory-retry').addEventListener(
      'click',
      withSound(() => {
        g.audio.play('select');
        g.startRun(g.classId);
      })
    );
    $('btn-victory-class').addEventListener('click', withSound(() => g.openClassSelect()));
    $('btn-victory-menu').addEventListener('click', withSound(() => g.toMenu()));

    // Поражение
    $('btn-defeat-retry').addEventListener(
      'click',
      withSound(() => {
        g.audio.play('select');
        g.startRun(g.classId);
      })
    );
    $('btn-defeat-class').addEventListener('click', withSound(() => g.openClassSelect()));
    $('btn-defeat-menu').addEventListener('click', withSound(() => g.toMenu()));

    // Модалка «Как играть»
    $('btn-help-close').addEventListener('click', withSound(() => this.closeHelp()));
    $('btn-help-ok').addEventListener('click', withSound(() => this.closeHelp()));
    this.els.modalHelp.addEventListener('click', (e) => {
      if (e.target === this.els.modalHelp) this.closeHelp();
    });
    document.addEventListener('keydown', (e) => {
      if (e.code === 'Escape' && !this.els.modalHelp.classList.contains('hidden')) {
        this.closeHelp();
      }
    });

    window.addEventListener('resize', () => {
      if (g.state === 'classSelect') this.renderClassPreviews();
    });
  }

  // ============================================================ ЭКРАНЫ
  hideAllPanels() {
    for (const id of PANEL_IDS) {
      const el = $(id);
      if (el) el.classList.add('hidden');
    }
  }

  hideMainScreens() {
    this.els.screenMenu.classList.add('hidden');
    this.els.screenClass.classList.add('hidden');
  }

  showScreen(name) {
    this.hideAllPanels();
    this.closeHelp();
    this.els.screenMenu.classList.toggle('hidden', name !== 'menu');
    this.els.screenClass.classList.toggle('hidden', name !== 'classSelect');
    if (name === 'classSelect') {
      this.updateModeSelection(this.game.mode);
      this.renderClassPreviews();
    }
  }

  updateModeSelection(mode) {
    const current = mode === 'endless' ? 'endless' : 'classic';
    document.querySelectorAll('[data-select-mode]').forEach((btn) => {
      const active = btn.dataset.selectMode === current;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
    if (this.els.classModeLabel) {
      this.els.classModeLabel.textContent =
        current === 'endless' ? 'Endless Mode · бесконечные волны' : 'Classic Mode · 10 волн и финальный босс';
    }
  }

  setHudVisible(visible) {
    this.els.hud.classList.toggle('hidden', !visible);
    if (!visible) {
      this.els.bossBar.classList.add('hidden');
      this._bossVisible = false;
    }
  }

  updateClassTheme(classId) {
    this.els.hud.dataset.class = classId === 'swordsman' ? 'swordsman' : 'archer';
    this.els.hudClassIcon.textContent = classId === 'swordsman' ? '⚔' : '➶';
    this._low = false;
    this.els.hud.classList.remove('low-hp');
    this._scale.clear();
    this._text.clear();
  }

  openHelp() {
    this.els.modalHelp.classList.remove('hidden');
    const ok = $('btn-help-ok');
    if (ok) ok.focus({ preventScroll: true });
  }

  closeHelp() {
    this.els.modalHelp.classList.add('hidden');
  }

  renderClassPreviews() {
    for (const classId of Object.keys(CLASSES)) {
      const canvas = $(`preview-${classId}`);
      if (!canvas) continue;
      try {
        renderClassPreview(canvas, classId);
      } catch (err) {
        console.warn('Не удалось отрисовать превью класса', classId, err);
      }
    }
  }

  // ============================================================ ПАУЗА
  showPause() {
    this.hideAllPanels();
    this.els.ovPause.classList.remove('hidden');
    const btn = $('btn-resume');
    if (btn) btn.focus({ preventScroll: true });
  }

  hidePause() {
    this.els.ovPause.classList.add('hidden');
  }

  // ============================================================ УЛУЧШЕНИЯ
  showUpgrades(choices, wave, player, opts = {}) {
    this.hideAllPanels();
    this.hidePause();
    const source = opts.source || 'wave';
    const endless = opts.mode === 'endless' || this.game.mode === 'endless';
    if (source === 'level') {
      this.els.upgradeEyebrow.textContent = `Улучшение за уровень ${opts.level ?? player.level}`;
    } else if (endless) {
      this.els.upgradeEyebrow.textContent = `Этап улучшений · после волны ${wave}`;
    } else {
      this.els.upgradeEyebrow.textContent = `Этап улучшений · после волны ${wave} из ${FINAL_WAVE}`;
    }
    const cont = this.els.upgradeCards;
    cont.replaceChildren();

    choices.forEach((u, index) => {
      const card = makeEl('button', 'upgrade-card');
      card.type = 'button';
      card.dataset.tone = u.tone || 'gold';
      if (u.signature) card.classList.add('signature');

      const idx = makeEl('span', 'upgrade-index', String(index + 1));
      const icon = makeEl('div', 'upgrade-icon', u.icon);
      const stacks = player.upgradeStacks?.[u.id] || 0;
      let tagText;
      if (u.signature) tagText = u.tag.includes('Уникальное') ? u.tag : `${u.tag} · Уникальное`;
      else if (stacks > 0) tagText = `${u.tag} · Уровень ${stacks + 1}`;
      else if (u.repeatableEndless) tagText = `${u.tag} · Бесконечное`;
      else tagText = `${u.tag} · Классическое`;
      const tag = makeEl('div', 'upgrade-tag', tagText);
      const title = makeEl('div', 'upgrade-title', u.title);
      const desc = makeEl('div', 'upgrade-desc', u.desc);

      card.append(idx, icon, tag, title, desc);
      card.addEventListener('click', () => {
        this.game.audio.unlock();
        this.game.audio.play('select');
        this.game.chooseUpgrade(index);
      });
      cont.appendChild(card);
    });

    this.els.ovUpgrade.classList.remove('hidden');
    const first = cont.querySelector('.upgrade-card');
    if (first) {
      setTimeout(() => {
        if (this.game.state === 'upgrade') first.focus({ preventScroll: true });
      }, 60);
    }
  }

  hideUpgrade() {
    this.els.ovUpgrade.classList.add('hidden');
    this.els.upgradeCards.replaceChildren();
  }

  // ============================================================ РЕЗУЛЬТАТЫ
  fillStats(container, stats, mode) {
    const items = [];
    items.push({ label: 'Герой', value: stats.className });
    if (mode === 'victory') {
      items.push({ label: 'Время', value: stats.timeStr, highlight: !!stats.newRecord });
      items.push({ label: 'Убито врагов', value: formatNumber(stats.kills) });
      items.push({ label: 'Уровень героя', value: String(stats.level) });
      items.push({
        label: stats.newRecord ? 'Новый рекорд!' : 'Лучшее время',
        value: formatTime(stats.bestTime),
        highlight: !!stats.newRecord,
      });
      items.push({ label: 'Побед всего', value: formatNumber(stats.victories) });
    } else if (stats.mode === 'endless') {
      items.push({ label: 'Волна', value: `Волна ${stats.wave}` });
      items.push({ label: 'Время', value: stats.timeStr });
      items.push({ label: 'Убито врагов', value: formatNumber(stats.kills) });
      items.push({ label: 'Уровень героя', value: String(stats.level) });
      items.push({ label: 'Нанесено урона', value: formatNumber(stats.damageDealt) });
      items.push({ label: 'Получено урона', value: formatNumber(stats.damageTaken) });
      if (stats.endlessRecords) {
        items.push({ label: 'Рекорд волны', value: String(stats.endlessRecords.maxWave), highlight: true });
        items.push({ label: 'Рекорд времени', value: formatTime(stats.endlessRecords.maxTime) });
      }
    } else {
      items.push({ label: 'Волна', value: `${clamp(stats.wave, 1, FINAL_WAVE)} / ${FINAL_WAVE}` });
      items.push({ label: 'Время', value: stats.timeStr });
      items.push({ label: 'Убито врагов', value: formatNumber(stats.kills) });
      items.push({ label: 'Уровень героя', value: String(stats.level) });
      items.push({ label: 'Нанесено урона', value: formatNumber(stats.damageDealt) });
      items.push({ label: 'Получено урона', value: formatNumber(stats.damageTaken) });
    }

    container.replaceChildren();
    for (const it of items) {
      const tile = makeEl('div', `stat${it.highlight ? ' highlight' : ''}`);
      tile.append(makeEl('span', 'stat-label', it.label), makeEl('span', 'stat-value', it.value));
      container.appendChild(tile);
    }
  }

  fillUpgrades(container, upgrades) {
    container.replaceChildren();
    if (!upgrades || upgrades.length === 0) {
      container.classList.add('hidden');
      return;
    }
    container.classList.remove('hidden');
    container.appendChild(makeEl('span', 'upgrade-summary-label', 'Улучшения'));
    for (const u of upgrades) {
      container.appendChild(makeEl('span', 'upgrade-chip', u.count > 1 ? `${u.label} ×${u.count}` : u.label));
    }
  }

  showVictory(stats) {
    this.hideAllPanels();
    this.hideMainScreens();
    this.clearBanner();
    this.setHudVisible(false);

    this.els.victorySub.textContent = stats.newRecord
      ? `Владыка Хаоса повержен за ${stats.timeStr} — новый рекорд! Арена снова свободна.`
      : `Владыка Хаоса повержен за ${stats.timeStr}. Арена снова свободна.`;
    this.fillStats(this.els.victoryStats, stats, 'victory');
    this.fillUpgrades(this.els.victoryUpgrades, stats.upgrades);
    this.els.ovVictory.classList.remove('hidden');
    const btn = $('btn-victory-retry');
    if (btn) btn.focus({ preventScroll: true });
  }

  showDefeat(stats) {
    this.hideAllPanels();
    this.hideMainScreens();
    this.clearBanner();
    this.setHudVisible(false);

    if (stats.mode === 'endless') {
      const bestWave = stats.endlessRecords ? stats.endlessRecords.maxWave : stats.wave;
      this.els.defeatSub.textContent = `Волна ${stats.wave} в бесконечном режиме стала последней. Рекорд: волна ${bestWave}. Попробуйте ещё!`;
    } else {
      this.els.defeatSub.textContent =
        stats.wave >= FINAL_WAVE
          ? 'Владыка Хаоса оказался сильнее… но в этот раз. Попробуйте ещё!'
          : `Волна ${clamp(stats.wave, 1, FINAL_WAVE)} из ${FINAL_WAVE} стала последней. Попробуйте другой класс или иной набор улучшений.`;
    }
    this.fillStats(this.els.defeatStats, stats, 'defeat');
    this.fillUpgrades(this.els.defeatUpgrades, stats.upgrades);
    this.els.ovDefeat.classList.remove('hidden');
    const btn = $('btn-defeat-retry');
    if (btn) btn.focus({ preventScroll: true });
  }

  // ============================================================ БАННЕР
  showBanner(title, subtitle, variant = 'wave') {
    const b = this.els.banner;
    this.els.bannerTitle.textContent = title || '';
    this.els.bannerSub.textContent = subtitle || '';
    b.dataset.variant = variant;
    b.classList.remove('hidden', 'fade', 'show');
    void b.offsetWidth;
    b.classList.add('show');

    clearTimeout(this._bannerTimer);
    clearTimeout(this._bannerFadeTimer);
    const hold = variant === 'boss' ? 2450 : 1900;
    this._bannerFadeTimer = setTimeout(() => {
      b.classList.add('fade');
    }, hold);
    this._bannerTimer = setTimeout(() => {
      b.classList.remove('show', 'fade');
      b.classList.add('hidden');
    }, hold + 380);
  }

  clearBanner() {
    clearTimeout(this._bannerTimer);
    clearTimeout(this._bannerFadeTimer);
    this.els.banner.classList.remove('show', 'fade');
    this.els.banner.classList.add('hidden');
  }

  // ============================================================ HUD
  _setText(key, el, value) {
    if (!el) return;
    if (this._text.get(key) === value) return;
    this._text.set(key, value);
    el.textContent = value;
  }

  _setScale(key, el, ratio) {
    if (!el) return;
    const v = Math.round(clamp(ratio, 0, 1) * 1000) / 1000;
    if (this._scale.get(key) === v) return;
    this._scale.set(key, v);
    el.style.transform = `scaleX(${v})`;
  }

  updateHud() {
    const g = this.game;
    const p = g.player;
    if (!p || !this.els.hud || g.state === 'menu' || g.state === 'classSelect') return;

    // Здоровье и опыт
    this._setScale('hp', this.els.hpFill, p.hp / p.maxHp);
    this._setText('hpText', this.els.hpText, `${Math.ceil(p.hp)} / ${Math.round(p.maxHp)}`);
    const low = p.hp / p.maxHp < 0.3 && !p.dead;
    if (this._low !== low) {
      this._low = low;
      this.els.hud.classList.toggle('low-hp', low);
    }

    this._setScale('xp', this.els.xpFill, p.xp / p.xpToNext);
    this._setText('xpLevel', this.els.xpLevel, `Ур. ${p.level}`);
    this._setText('xpText', this.els.xpText, `${Math.floor(p.xp)} / ${p.xpToNext}`);

    // Волна, цель, время, убийства
    const endless = g.mode === 'endless';
    const waveText = endless ? `Волна ${g.wave} · Endless` : `Волна ${clamp(g.wave, 1, FINAL_WAVE)} / ${FINAL_WAVE}`;
    this._setText('wave', this.els.hudWave, waveText);

    let objective;
    if (g.boss && !g.boss.dead) {
      objective = `${g.boss.name} на арене`;
    } else if (g.nextAction === 'victory') {
      objective = 'Владыка Хаоса повержен!';
    } else if (g.state === 'upgrade' || g.nextAction === 'upgrade') {
      objective = 'Волна зачищена';
    } else {
      const alive = g.enemies.length + g.waves.pendingCount();
      objective = alive > 0 ? `Врагов: ${alive}` : 'Волна зачищена';
    }
    this._setText('objective', this.els.hudObjective, objective);
    const upcoming = getUpcomingBoss(g.wave, g.mode);
    let bossPreview;
    if (upcoming) {
      bossPreview = `Следующий босс: ${upcoming.name} · волна ${upcoming.wave}`;
    } else {
      bossPreview = endless ? 'Боссы каждые 5 волн' : 'Финальный босс повержен';
    }
    this._setText('bossPreview', this.els.hudBossPreview, bossPreview);
    this._setText('time', this.els.hudTime, formatTime(g.time));
    this._setText('kills', this.els.hudKills, String(g.kills));

    // Полоса босса
    const boss = g.boss && !g.boss.dead ? g.boss : null;
    const showBoss = !!boss && (g.state === 'playing' || g.state === 'paused' || g.state === 'upgrade' || g.state === 'defeat');
    if (showBoss !== this._bossVisible) {
      this._bossVisible = showBoss;
      this.els.bossBar.classList.toggle('hidden', !showBoss);
    }
    if (showBoss) {
      this._setText('bossName', this.els.bossName, boss.name);
      this._setText('bossTitle', this.els.bossTitle, boss.title);
      this._setScale('bossHp', this.els.bossFill, boss.hp / boss.maxHp);
      const phase2 = boss.phase >= 2;
      if (this._bossPhase2 !== phase2) {
        this._bossPhase2 = phase2;
        this.els.bossBar.classList.toggle('phase2', phase2);
      }
    } else {
      this._bossPhase2 = null;
    }
  }

  pulseLevel() {
    const bar = this.els.xpBar;
    if (!bar) return;
    bar.classList.remove('levelup');
    void bar.offsetWidth;
    bar.classList.add('levelup');
    clearTimeout(this._levelTimer);
    this._levelTimer = setTimeout(() => bar.classList.remove('levelup'), 750);
  }

  // ============================================================ ЗВУК / РЕКОРДЫ
  updateSoundButtons(enabled) {
    const on = !!enabled;
    const menuBtn = $('btn-sound-menu');
    const pauseBtn = $('btn-sound-pause');
    const hudBtn = $('btn-sound-hud');
    if (menuBtn) {
      menuBtn.textContent = on ? 'Звук: вкл' : 'Звук: выкл';
      menuBtn.classList.toggle('muted', !on);
      menuBtn.setAttribute('aria-pressed', String(on));
    }
    if (pauseBtn) {
      pauseBtn.textContent = on ? 'Звук: вкл' : 'Звук: выкл';
      pauseBtn.classList.toggle('muted', !on);
      pauseBtn.setAttribute('aria-pressed', String(on));
    }
    if (hudBtn) {
      hudBtn.textContent = on ? '♪' : '♪';
      hudBtn.classList.toggle('muted', !on);
      hudBtn.setAttribute('aria-pressed', String(on));
      hudBtn.title = on ? 'Звук включён (M)' : 'Звук выключен (M)';
    }
  }

  updateMenuRecords(records, endlessRecords) {
    const el = this.els.menuRecords;
    if (el) {
      if (records && records.victories > 0) {
        const best = records.bestTime != null ? ` · лучшее время: ${formatTime(records.bestTime)}` : '';
        el.textContent = `Classic — побед: ${records.victories}${best}`;
      } else {
        el.textContent = 'Classic — побед пока нет: одолейте Владыку Хаоса';
      }
    }
    const endlessEl = this.els.menuEndlessRecords;
    if (endlessEl) {
      if (endlessRecords && endlessRecords.maxWave > 0) {
        endlessEl.textContent = `Endless — волна ${endlessRecords.maxWave} · ур. ${endlessRecords.maxLevel} · ${formatTime(endlessRecords.maxTime)} · убито ${formatNumber(endlessRecords.maxKills)}`;
      } else {
        endlessEl.textContent = 'Endless — рекордов пока нет: проверьте, сколько волн вы переживёте';
      }
    }
  }
}
