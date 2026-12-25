// UI-контроллер: экраны, HUD, баннеры, карточки улучшений, результаты, лобби.
// DOM-разметка находится в index.html, стили — в /css/style.css.

import { CLASSES } from '../entities/classes.js';
import { FINAL_WAVE, getUpcomingBoss } from '../game/waves.js';
import { clamp, formatTime, formatNumber } from '../core/utils.js';
import { renderClassPreview } from '../render/sprites.js';

const $ = (id) => document.getElementById(id);
const PANEL_IDS = ['ov-pause', 'ov-upgrade', 'ov-victory', 'ov-defeat', 'ov-net-result', 'ov-director'];
const MODE_NAMES = {
  classic: 'Classic Mode · 15 волн и финальный босс',
  endless: 'Endless Mode · бесконечные волны',
  chaos: 'Chaos Mode · случайные события Хаоса',
  director: 'Chaos Mode + Endless · AI Chaos Director',
};
const MODE_SHORT = {
  classic: 'Classic Mode',
  endless: 'Endless Mode',
  chaos: 'Chaos Mode',
  director: 'Chaos Mode + Endless · AI Director',
};

function makeEl(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}

export class UI {
  constructor(game) {
    this.game = game;
    this.netClient = null;
    this._text = new Map();
    this._scale = new Map();
    this._bannerTimer = null;
    this._bannerFadeTimer = null;
    this._levelTimer = null;
    this._bossVisible = false;
    this._low = false;
    this._lobbyBound = false;
    this._lobbyStatusError = false;

    this.els = {
      hud: $('hud'),
      hudClassIcon: $('hud-class-icon'),
      hpFill: $('hp-fill'),
      hpText: $('hp-text'),
      xpFill: $('xp-fill'),
      xpBar: $('xp-bar'),
      xpLevel: $('xp-level'),
      xpText: $('xp-text'),
      manaBar: $('mana-bar'),
      manaFill: $('mana-fill'),
      manaText: $('mana-text'),
      hudWave: $('hud-wave'),
      hudObjective: $('hud-objective'),
      hudBossPreview: $('hud-boss-preview'),
      hudTime: $('hud-time'),
      hudKills: $('hud-kills'),
      hudChaos: $('hud-chaos'),
      hudChaosIcon: $('hud-chaos-icon'),
      hudChaosName: $('hud-chaos-name'),
      hudChaosTimer: $('hud-chaos-timer'),
      hudChaosFill: $('hud-chaos-fill'),
      hudNetDot: $('hud-net-dot'),
      hudNetLabel: $('hud-net-label'),
      bossBar: $('boss-bar'),
      bossFill: $('boss-fill'),
      bossName: $('boss-name'),
      bossTitle: $('boss-title'),

      banner: $('banner'),
      bannerTitle: $('banner-title'),
      bannerSub: $('banner-sub'),

      screenMenu: $('screen-menu'),
      screenClass: $('screen-class-select'),
      screenMageSpec: $('screen-mage-spec'),
      screenLobby: $('screen-lobby'),
      mageSpecModeLabel: $('mage-spec-mode-label'),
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

      ovNetResult: $('ov-net-result'),
      netResultPanel: $('net-result-panel'),
      netResultEmblem: $('net-result-emblem'),
      netResultEyebrow: $('net-result-eyebrow'),
      netResultTitle: $('net-result-title'),
      netResultSub: $('net-result-sub'),
      netResultStats: $('net-result-stats'),
      netResultUpgrades: $('net-result-upgrades'),

      menuRecords: $('menu-records'),
      menuEndlessRecords: $('menu-endless-records'),
      menuChaosRecords: $('menu-chaos-records'),
      classModeLabel: $('class-mode-label'),

      lobbyCodeBox: $('lobby-code-box'),
      lobbyCode: $('lobby-code'),
      lobbyStatus: $('lobby-status'),
      lobbyClass: $('lobby-class'),
      lobbyPlayers: $('lobby-players'),
      lobbyPlayerCount: $('lobby-player-count'),
      lobbyModeNote: $('lobby-mode-note'),
      btnLobbyReady: $('btn-lobby-ready'),
      btnLobbyStart: $('btn-lobby-start'),
      btnLobbyCreate: $('btn-lobby-create'),
      btnLobbyJoin: $('btn-lobby-join'),
      lobbyCodeInput: $('lobby-code-input'),

      chaosEndlessWrap: $('chaos-endless-wrap'),
      chaosEndlessToggle: $('chaos-endless-toggle'),
      lobbyEndlessWrap: $('lobby-endless-wrap'),
      lobbyEndlessToggle: $('lobby-endless-toggle'),

      ovDirector: $('ov-director'),
      directorTitle: $('director-title'),
      directorSub: $('director-sub'),
      directorParticipants: $('director-participants'),
      directorForm: $('director-form'),
      directorPromptInput: $('director-prompt-input'),
      directorCharCount: $('director-char-count'),
      btnDirectorSubmit: $('btn-director-submit'),
      directorError: $('director-error'),
      directorStatus: $('director-status'),
      directorResult: $('director-result'),
      directorResultBadge: $('director-result-badge'),
      directorResultTitle: $('director-result-title'),
      directorResultDesc: $('director-result-desc'),
      directorResultEffects: $('director-result-effects'),
      directorResultMix: $('director-result-mix'),
      btnDirectorResultClose: $('btn-director-result-close'),
    };
    this._directorRun = null;
    this._directorSubmitted = false;
    this._directorNeedFocus = false;
    this._directorFocusTimer = null;
    this._directorResultTimer = null;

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
    $('btn-play')?.addEventListener(
      'click',
      withSound(() => {
        g.audio.play('select');
        g.openClassSelect();
      })
    );
    $('btn-howto')?.addEventListener('click', withSound(() => this.openHelp()));
    $('btn-multiplayer')?.addEventListener(
      'click',
      withSound(() => {
        g.audio.play('select');
        g.openLobby();
      })
    );

    // Выбор режима (Classic / Endless / Chaos)
    document.querySelectorAll('[data-select-mode]').forEach((btn) => {
      btn.addEventListener(
        'click',
        withSound(() => {
          g.audio.play('select');
          g.setMode(btn.dataset.selectMode);
        })
      );
    });

    // Chaos Mode + Endless (AI Chaos Director) в главном меню.
    this.els.chaosEndlessToggle?.addEventListener('change', (e) => {
      g.audio.unlock();
      g.audio.play('select');
      g.setEndless?.(!!e.target.checked);
    });

    // AI Chaos Director: форма идеи и сводка результата.
    this.els.directorPromptInput?.addEventListener('input', () => this._updateDirectorCharCount());
    this.els.btnDirectorSubmit?.addEventListener('click', async () => {
      g.audio.unlock();
      g.audio.play('click');
      const text = this.els.directorPromptInput?.value || '';
      this.setDirectorError('');
      const request = Symbol();
      this._directorPending = request;
      this.els.btnDirectorSubmit.disabled = true;
      try {
        const res = await g.submitDirectorPrompt?.(text);
        if (this._directorPending === request && res?.ok === false) {
          this.setDirectorError(res.message || 'Не удалось отправить идею');
        }
      } finally {
        if (this._directorPending === request) {
          this._directorPending = null;
          this.els.btnDirectorSubmit.disabled = !!this.els.directorPromptInput?.disabled;
        }
      }
    });
    this.els.directorPromptInput?.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.code !== 'Enter') return;
      if (e.isComposing || e.keyCode === 229) return;
      // Shift+Enter оставляет перенос строки; Enter отправляет идею.
      if (e.shiftKey) return;
      if (e.repeat) {
        e.preventDefault();
        return;
      }
      e.preventDefault();
      this.els.btnDirectorSubmit?.click();
    });
    this.els.btnDirectorResultClose?.addEventListener('click', () => this.hideDirectorResult());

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
    $('btn-class-back')?.addEventListener('click', withSound(() => g.toMenu()));

    // Выбор стихии мага
    document.querySelectorAll('[data-select-element]').forEach((btn) => {
      btn.addEventListener(
        'click',
        withSound(() => {
          g.chooseMageElement(btn.dataset.selectElement);
        })
      );
    });
    $('btn-mage-spec-back')?.addEventListener('click', withSound(() => g.openClassSelect()));

    // Звук (все кнопки)
    ['btn-sound-menu', 'btn-sound-pause', 'btn-sound-hud'].forEach((id) => {
      const el = $(id);
      if (el) el.addEventListener('click', () => g.toggleSound());
    });

    // Громкость
    for (const id of ['volume-menu', 'volume-pause']) {
      const input = $(id);
      if (!input) continue;
      input.addEventListener('input', () => {
        g.audio.unlock();
        g.setVolume(Number(input.value) / 100);
      });
    }

    // HUD
    $('btn-pause')?.addEventListener(
      'click',
      withSound(() => {
        if (g.state === 'playing') g.togglePause(true);
      })
    );

    // Пауза
    $('btn-resume')?.addEventListener('click', withSound(() => g.resumeFromPause()));
    $('btn-restart-pause')?.addEventListener(
      'click',
      withSound(() => {
        g.audio.play('select');
        if (g.net || g.isNetGuest) {
          this.setLobbyStatus('Перезапуск доступен только в одиночной игре', true);
          g.returnToLobby();
          return;
        }
        g.startRun(g.classId);
      })
    );
    $('btn-menu-pause')?.addEventListener('click', withSound(() => g.toMenu()));

    // Победа
    $('btn-victory-retry')?.addEventListener(
      'click',
      withSound(() => {
        g.audio.play('select');
        g.startRun(g.classId);
      })
    );
    $('btn-victory-class')?.addEventListener('click', withSound(() => g.openClassSelect()));
    $('btn-victory-menu')?.addEventListener('click', withSound(() => g.toMenu()));

    // Поражение
    $('btn-defeat-retry')?.addEventListener(
      'click',
      withSound(() => {
        g.audio.play('select');
        g.startRun(g.classId);
      })
    );
    $('btn-defeat-class')?.addEventListener('click', withSound(() => g.openClassSelect()));
    $('btn-defeat-menu')?.addEventListener('click', withSound(() => g.toMenu()));

    // Сетевой результат
    $('btn-net-result-lobby')?.addEventListener('click', withSound(() => g.returnToLobby()));
    $('btn-net-result-menu')?.addEventListener('click', withSound(() => g.toMenu()));

    // Лобби: навигация (сетевая часть в bindNetwork)
    $('btn-lobby-back')?.addEventListener(
      'click',
      withSound(async () => {
        const nc = this.game.netClient;
        if (nc) {
          try {
            await nc.leaveRoom();
          } catch {
            /* ignore */
          }
        }
        g.toMenu();
      })
    );

    // Модалка «Как играть»
    $('btn-help-close')?.addEventListener('click', withSound(() => this.closeHelp()));
    $('btn-help-ok')?.addEventListener('click', withSound(() => this.closeHelp()));
    this.els.modalHelp?.addEventListener('click', (e) => {
      if (e.target === this.els.modalHelp) this.closeHelp();
    });
    document.addEventListener('keydown', (e) => {
      if (e.code === 'Escape' && !this.els.modalHelp?.classList.contains('hidden')) {
        this.closeHelp();
      }
    });

    window.addEventListener('resize', () => {
      if (g.state === 'classSelect') this.renderClassPreviews();
    });
  }

  // Сетевая часть лобби подключается после создания NetworkClient в Game.
  bindNetwork() {
    const g = this.game;
    const nc = g.netClient;
    if (!nc || this._lobbyBound) return;
    this.netClient = nc;
    this._lobbyBound = true;

    this.els.btnLobbyCreate?.addEventListener('click', async () => {
      g.audio.unlock();
      g.audio.play('click');
      if (!nc.available) {
        this.setLobbyStatus('Сетевой клиент не загружен. Запустите игру через сервер (npm start).', true);
        return;
      }
      this._lobbyStatusError = false;
      this.setLobbyStatus('Создаём комнату…');
      try {
        const classId = this.els.lobbyClass?.value || g.classId || 'archer';
        const roomMode = g.mode === 'chaos' && g.endless ? 'chaos' : g.mode;
        await nc.createRoom({ name: 'Выживший', classId, mode: roomMode, endless: g.mode === 'chaos' && !!g.endless });
        this.renderLobby(nc.room);
        this.setLobbyStatus(`Комната ${nc.room.code} создана. Передайте код друзьям!`);
      } catch (err) {
        this.setLobbyStatus(err?.message || 'Не удалось создать комнату', true);
      }
    });

    const joinRoom = async () => {
      g.audio.unlock();
      g.audio.play('click');
      if (!nc.available) {
        this.setLobbyStatus('Сетевой клиент не загружен. Запустите игру через сервер (npm start).', true);
        return;
      }
      const code = (this.els.lobbyCodeInput?.value || '').trim().toUpperCase();
      if (!code) {
        this.setLobbyStatus('Введите код комнаты', true);
        this.els.lobbyCodeInput?.focus();
        return;
      }
      this._lobbyStatusError = false;
      this.setLobbyStatus('Подключаемся к комнате…');
      try {
        const classId = this.els.lobbyClass?.value || g.classId || 'archer';
        await nc.joinRoom({ code, name: '', classId });
        this.renderLobby(nc.room);
        this.setLobbyStatus(`Вы вошли в комнату ${nc.room.code}. Нажмите «Готов».`);
      } catch (err) {
        this.setLobbyStatus(err?.message || 'Не удалось войти в комнату', true);
      }
    };
    this.els.btnLobbyJoin?.addEventListener('click', joinRoom);
    this.els.lobbyCodeInput?.addEventListener('keydown', (e) => {
      if (e.code === 'Enter') joinRoom();
    });

    this.els.lobbyClass?.addEventListener('change', async () => {
      const classId = this.els.lobbyClass.value;
      g.classId = classId;
      g.audio.play('select');
      if (!nc.inRoom) return;
      try {
        await nc.setClass(classId);
      } catch (err) {
        this.setLobbyStatus(err?.message || 'Не удалось сменить класс', true);
      }
    });

    this.els.btnLobbyReady?.addEventListener('click', async () => {
      g.audio.unlock();
      g.audio.play('click');
      if (!nc.inRoom) return;
      const me = nc.room.players.find((p) => p.id === nc.id);
      try {
        await nc.setReady(!me?.ready);
      } catch (err) {
        this.setLobbyStatus(err?.message || 'Не удалось изменить готовность', true);
      }
    });

    this.els.btnLobbyStart?.addEventListener('click', async () => {
      g.audio.unlock();
      g.audio.play('select');
      if (!nc.inRoom) return;
      try {
        await nc.startGame();
      } catch (err) {
        this.setLobbyStatus(err?.message || 'Не удалось начать бой', true);
      }
    });

    this.els.lobbyEndlessToggle?.addEventListener('change', async (e) => {
      g.audio.unlock();
      g.audio.play('click');
      if (!nc.inRoom || !nc.isHost) return;
      try {
        await nc.setEndless(!!e.target.checked);
        this.renderLobby(nc.room);
      } catch (err) {
        e.target.checked = !!nc.room?.endless;
        this.setLobbyStatus(err?.message || 'Не удалось изменить режим', true);
      }
    });

    nc.on('connection', (info) => {
      if (!info.connected && g.state === 'lobby') {
        this.setLobbyStatus(info.error || 'Нет связи с сервером', true);
      }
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
    this.els.screenMenu?.classList.add('hidden');
    this.els.screenClass?.classList.add('hidden');
    this.els.screenMageSpec?.classList.add('hidden');
    this.els.screenLobby?.classList.add('hidden');
  }

  showScreen(name) {
    this.hideAllPanels();
    this.closeHelp();
    this.els.screenMenu?.classList.toggle('hidden', name !== 'menu');
    this.els.screenClass?.classList.toggle('hidden', name !== 'classSelect');
    this.els.screenMageSpec?.classList.toggle('hidden', name !== 'mageSpec');
    this.els.screenLobby?.classList.toggle('hidden', name !== 'lobby');
    if (name === 'classSelect') {
      this.updateModeSelection(this.game.mode);
      this.renderClassPreviews();
    }
    if (name === 'mageSpec') {
      const m = this._modeKey(this.game.mode, this.game.endless);
      if (this.els.mageSpecModeLabel) {
        this.els.mageSpecModeLabel.textContent = `Маг · ${MODE_SHORT[m] || MODE_SHORT.classic}`;
      }
    }
    if (name === 'lobby') {
      this.renderLobby(this.game.netClient?.room || null);
    }
  }

  _modeKey(mode, endless) {
    if (mode === 'endless') return 'endless';
    if (mode === 'chaos') return endless ? 'director' : 'chaos';
    return 'classic';
  }

  updateModeSelection(mode) {
    const current = mode === 'endless' ? 'endless' : mode === 'chaos' ? 'chaos' : 'classic';
    document.querySelectorAll('[data-select-mode]').forEach((btn) => {
      const active = btn.dataset.selectMode === current;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
    const directorOn = current === 'chaos' && !!this.game.endless;
    if (this.els.chaosEndlessWrap) {
      this.els.chaosEndlessWrap.classList.toggle('hidden', current !== 'chaos');
      if (current !== 'chaos' && this.els.chaosEndlessToggle) this.els.chaosEndlessToggle.checked = false;
    }
    if (this.els.chaosEndlessToggle) {
      const wanted = directorOn;
      if (this.els.chaosEndlessToggle.checked !== wanted) this.els.chaosEndlessToggle.checked = wanted;
    }
    const labelKey = this._modeKey(current, this.game.endless);
    if (this.els.classModeLabel) {
      this.els.classModeLabel.textContent = MODE_NAMES[labelKey];
    }
    if (this.els.lobbyModeNote) {
      const room = this.game.netClient?.room;
      const m = room ? this._modeKey(room.mode, room.endless) : labelKey;
      this.els.lobbyModeNote.textContent = `Режим: ${MODE_SHORT[m] || MODE_NAMES[m]}`;
    }
  }

  setHudVisible(visible) {
    this.els.hud?.classList.toggle('hidden', !visible);
    if (!visible) {
      this.els.bossBar?.classList.add('hidden');
      this.els.hudChaos?.classList.add('hidden');
      this._bossVisible = false;
    }
  }

  updateClassTheme(classId) {
    const cls = CLASSES[classId] || CLASSES.archer;
    if (this.els.hud) this.els.hud.dataset.class = cls.id;
    if (this.els.hudClassIcon) this.els.hudClassIcon.textContent = cls.icon || '➶';
    this._low = false;
    this._manaVisible = null;
    this._manaState = null;
    this._manaElement = null;
    this.els.hud?.classList.remove('low-hp');
    this._scale.clear();
    this._text.clear();
  }

  openHelp() {
    this.els.modalHelp?.classList.remove('hidden');
    const ok = $('btn-help-ok');
    if (ok) ok.focus({ preventScroll: true });
  }

  closeHelp() {
    this.els.modalHelp?.classList.add('hidden');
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

  // ============================================================ ЛОББИ
  setLobbyStatus(text, isError = false) {
    const el = this.els.lobbyStatus;
    if (!el) return;
    el.textContent = text || '';
    el.dataset.error = isError ? 'true' : 'false';
    this._lobbyStatusError = !!isError;
  }

  renderLobby(room) {
    const nc = this.game.netClient;
    const myId = nc?.id || null;
    const inRoom = !!room;
    const me = inRoom ? room.players.find((p) => p.id === myId) : null;
    const isHost = !!room && room.hostId === myId;

    if (this.els.lobbyCodeBox) this.els.lobbyCodeBox.classList.toggle('hidden', !inRoom);
    if (this.els.lobbyCode) this.els.lobbyCode.textContent = room?.code || '------';
    if (this.els.lobbyClass) {
      this.els.lobbyClass.disabled = !inRoom;
      if (me?.classId) this.els.lobbyClass.value = me.classId;
      else if (this.game.classId) this.els.lobbyClass.value = this.game.classId;
    }
    if (this.els.lobbyPlayerCount) {
      this.els.lobbyPlayerCount.textContent = `${room ? room.players.length : 0} / 4`;
    }
    if (this.els.lobbyModeNote) {
      const m = room ? this._modeKey(room.mode, room.endless) : this._modeKey(this.game.mode, this.game.endless);
      this.els.lobbyModeNote.textContent = `Режим: ${MODE_SHORT[m] || MODE_NAMES[m]}`;
    }
    if (this.els.lobbyEndlessWrap) {
      const chaosRoom = !!room && room.mode === 'chaos';
      this.els.lobbyEndlessWrap.classList.toggle('hidden', !chaosRoom);
      if (this.els.lobbyEndlessToggle) {
        this.els.lobbyEndlessToggle.checked = !!room?.endless;
        this.els.lobbyEndlessToggle.disabled = !chaosRoom || !isHost || room.state !== 'lobby';
      }
    }

    const cont = this.els.lobbyPlayers;
    if (cont) {
      cont.replaceChildren();
      if (!room) {
        cont.appendChild(makeEl('div', 'lobby-empty', 'Пока никого. Создайте комнату или введите код.'));
      } else {
        for (const p of room.players) {
          const cls = CLASSES[p.classId] || CLASSES.archer;
          const row = makeEl('div', 'lobby-player');
          if (p.id === myId) row.classList.add('is-me');
          row.style.setProperty('--accent', cls.color);
          row.style.setProperty('--accent-rgb', hexToRgb(cls.color));
          const icon = makeEl('span', 'lobby-player-icon', cls.icon);
          const info = makeEl('div', 'lobby-player-info');
          const nameText = `${p.name}${p.id === myId ? ' (вы)' : ''}`;
          info.append(
            makeEl('div', 'lobby-player-name', nameText),
            makeEl('div', 'lobby-player-class', `${cls.name} · ${cls.role}`)
          );
          const badges = makeEl('div', 'lobby-player-badges');
          if (p.isHost || p.id === room.hostId) badges.appendChild(makeEl('span', 'lobby-badge host', 'Хост'));
          if (p.ready) badges.appendChild(makeEl('span', 'lobby-badge ready', 'Готов'));
          else badges.appendChild(makeEl('span', 'lobby-badge', 'Не готов'));
          row.append(icon, info, badges);
          cont.appendChild(row);
        }
      }
    }

    if (this.els.btnLobbyReady) {
      const disabled = !room || !me || isHost || room.state !== 'lobby';
      this.els.btnLobbyReady.disabled = disabled;
      this.els.btnLobbyReady.textContent = me?.ready ? 'Не готов' : 'Готов';
    }
    if (this.els.btnLobbyStart) {
      const othersReady = !!room && room.players.every((p) => p.id === room.hostId || p.ready);
      const disabled = !room || !isHost || room.state !== 'lobby' || !othersReady;
      this.els.btnLobbyStart.disabled = disabled;
      const span = this.els.btnLobbyStart.querySelector('.btn-text');
      if (span) span.textContent = room?.state === 'playing' ? 'Бой идёт…' : 'Начать бой';
    }
    if (this.els.btnLobbyCreate) {
      this.els.btnLobbyCreate.textContent = inRoom ? 'Создать новую комнату' : 'Создать комнату';
    }

    if (room && !this._lobbyStatusError) {
      this.setLobbyStatus(
        isHost
          ? 'Вы хост. Дождитесь готовности игроков и начните бой.'
          : 'Выберите класс и нажмите «Готов».'
      );
    } else if (!room && !this._lobbyStatusError && this.els.lobbyStatus?.textContent === '') {
      this.setLobbyStatus('Не подключено');
    }
  }

  // ============================================================ ПАУЗА
  showPause() {
    this.hideAllPanels();
    this.els.ovPause?.classList.remove('hidden');
    const btn = $('btn-resume');
    if (btn) btn.focus({ preventScroll: true });
  }

  hidePause() {
    this.els.ovPause?.classList.add('hidden');
  }

  // ============================================================ УЛУЧШЕНИЯ
  showUpgrades(choices, wave, player, opts = {}) {
    this.hideAllPanels();
    this.hidePause();
    const source = opts.source || 'wave';
    const endless =
      opts.mode === 'endless' ||
      this.game.mode === 'endless' ||
      (typeof this.game.isEndlessRun === 'function' && this.game.isEndlessRun());
    if (source === 'level') {
      this.els.upgradeEyebrow.textContent = `Улучшение за уровень ${opts.level ?? player.level}`;
    } else if (endless) {
      this.els.upgradeEyebrow.textContent = `Этап улучшений · после волны ${wave}`;
    } else {
      this.els.upgradeEyebrow.textContent = `Этап улучшений · после волны ${wave} из ${FINAL_WAVE}`;
    }
    const cont = this.els.upgradeCards;
    if (!cont) return;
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

    this.els.ovUpgrade?.classList.remove('hidden');
    const first = cont.querySelector('.upgrade-card');
    if (first) {
      setTimeout(() => {
        if (this.game.state === 'upgrade') first.focus({ preventScroll: true });
      }, 60);
    }
  }

  hideUpgrade() {
    this.els.ovUpgrade?.classList.add('hidden');
    this.els.upgradeCards?.replaceChildren();
  }

  // ============================================================ РЕЗУЛЬТАТЫ
  fillStats(container, stats, mode) {
    if (!container) return;
    const items = [];
    items.push({ label: 'Герой', value: stats.className || '—' });
    if (mode === 'victory') {
      items.push({ label: 'Время', value: stats.timeStr, highlight: !!stats.newRecord });
      items.push({ label: 'Убито врагов', value: formatNumber(stats.kills) });
      items.push({ label: 'Уровень героя', value: String(stats.level) });
      items.push({
        label: stats.newRecord ? 'Новый рекорд!' : 'Лучшее время',
        value: formatTime(stats.bestTime || stats.time),
        highlight: !!stats.newRecord,
      });
      items.push({ label: 'Побед всего', value: formatNumber(stats.victories || 0) });
    } else if (stats.mode === 'endless') {
      items.push({ label: 'Волна', value: `Волна ${stats.wave}` });
      items.push({ label: 'Время', value: stats.timeStr });
      items.push({ label: 'Убито врагов', value: formatNumber(stats.kills) });
      items.push({ label: 'Уровень героя', value: String(stats.level) });
      items.push({ label: 'Нанесено урона', value: formatNumber(stats.damageDealt || 0) });
      items.push({ label: 'Получено урона', value: formatNumber(stats.damageTaken || 0) });
      if (stats.endlessRecords) {
        items.push({ label: 'Рекорд волны', value: String(stats.endlessRecords.maxWave), highlight: true });
        items.push({ label: 'Рекорд времени', value: formatTime(stats.endlessRecords.maxTime) });
      }
    } else if (stats.mode === 'chaos') {
      items.push({ label: 'Волна', value: `${clamp(stats.wave, 1, FINAL_WAVE)} / ${FINAL_WAVE}` });
      items.push({ label: 'Время', value: stats.timeStr });
      items.push({ label: 'Убито врагов', value: formatNumber(stats.kills) });
      items.push({ label: 'Уровень героя', value: String(stats.level) });
      items.push({ label: 'Событий пережито', value: String(stats.chaosEventsSurvived || 0) });
      items.push({ label: 'Нанесено урона', value: formatNumber(stats.damageDealt || 0) });
    } else {
      items.push({ label: 'Волна', value: `${clamp(stats.wave, 1, FINAL_WAVE)} / ${FINAL_WAVE}` });
      items.push({ label: 'Время', value: stats.timeStr });
      items.push({ label: 'Убито врагов', value: formatNumber(stats.kills) });
      items.push({ label: 'Уровень героя', value: String(stats.level) });
      items.push({ label: 'Нанесено урона', value: formatNumber(stats.damageDealt || 0) });
      items.push({ label: 'Получено урона', value: formatNumber(stats.damageTaken || 0) });
    }

    container.replaceChildren();
    for (const it of items) {
      const tile = makeEl('div', `stat${it.highlight ? ' highlight' : ''}`);
      tile.append(makeEl('span', 'stat-label', it.label), makeEl('span', 'stat-value', it.value));
      container.appendChild(tile);
    }
  }

  fillUpgrades(container, upgrades) {
    if (!container) return;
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
    this.els.ovVictory?.classList.remove('hidden');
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
    } else if (stats.mode === 'chaos') {
      this.els.defeatSub.textContent =
        stats.wave >= FINAL_WAVE
          ? 'Владыка Хаоса оказался сильнее… но в этот раз. Попробуйте ещё!'
          : `Хаос поглотил героя на волне ${clamp(stats.wave, 1, FINAL_WAVE)} из ${FINAL_WAVE}. Событий пережито: ${stats.chaosEventsSurvived || 0}.`;
    } else {
      this.els.defeatSub.textContent =
        stats.wave >= FINAL_WAVE
          ? 'Владыка Хаоса оказался сильнее… но в этот раз. Попробуйте ещё!'
          : `Волна ${clamp(stats.wave, 1, FINAL_WAVE)} из ${FINAL_WAVE} стала последней. Попробуйте другой класс или иной набор улучшений.`;
    }
    this.fillStats(this.els.defeatStats, stats, 'defeat');
    this.fillUpgrades(this.els.defeatUpgrades, stats.upgrades);
    this.els.ovDefeat?.classList.remove('hidden');
    const btn = $('btn-defeat-retry');
    if (btn) btn.focus({ preventScroll: true });
  }

  showNetworkResult(result, stats) {
    this.hideAllPanels();
    this.hideMainScreens();
    this.clearBanner();
    this.setHudVisible(false);
    const win = result === 'victory';
    const panel = this.els.netResultPanel;
    if (panel) {
      panel.classList.toggle('victory', win);
      panel.classList.toggle('defeat', !win);
    }
    if (this.els.netResultEmblem) {
      this.els.netResultEmblem.textContent = win ? '✦' : '☠';
      this.els.netResultEmblem.classList.toggle('victory-emblem', win);
      this.els.netResultEmblem.classList.toggle('defeat-emblem', !win);
    }
    if (this.els.netResultEyebrow) {
      this.els.netResultEyebrow.textContent = win ? 'Команда победила' : 'Команда пала';
    }
    if (this.els.netResultTitle) {
      this.els.netResultTitle.textContent = win ? 'Победа!' : 'Поражение';
    }
    if (this.els.netResultSub) {
      this.els.netResultSub.textContent = win
        ? 'Владыка Хаоса повержен общими усилиями. Арена свободна!'
        : `Сетевая вылазка завершилась на волне ${stats?.wave ?? '—'}. Попробуйте ещё раз!`;
    }
    this.fillStats(this.els.netResultStats, stats || {}, win ? 'victory' : 'defeat');
    this.fillUpgrades(this.els.netResultUpgrades, stats?.upgrades);
    this.els.ovNetResult?.classList.remove('hidden');
    const btn = $('btn-net-result-lobby');
    if (btn) btn.focus({ preventScroll: true });
  }

  hideNetworkResult() {
    this.els.ovNetResult?.classList.add('hidden');
  }

  // ============================================================ БАННЕР
  showBanner(title, subtitle, variant = 'wave') {
    const b = this.els.banner;
    if (!b) return;
    this.els.bannerTitle.textContent = title || '';
    this.els.bannerSub.textContent = subtitle || '';
    b.dataset.variant = variant;
    b.classList.remove('hidden', 'fade', 'show');
    void b.offsetWidth;
    b.classList.add('show');

    clearTimeout(this._bannerTimer);
    clearTimeout(this._bannerFadeTimer);
    const hold = variant === 'boss' ? 2450 : variant === 'chaos' ? 3200 : 1900;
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
    this.els.banner?.classList.remove('show', 'fade');
    this.els.banner?.classList.add('hidden');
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
    const v = Math.round(clamp(Number.isFinite(ratio) ? ratio : 0, 0, 1) * 1000) / 1000;
    if (this._scale.get(key) === v) return;
    this._scale.set(key, v);
    el.style.transform = `scaleX(${v})`;
  }

  updateHud() {
    const g = this.game;
    const p = g.player;
    if (!p || !this.els.hud || g.state === 'menu' || g.state === 'classSelect' || g.state === 'mageSpec' || g.state === 'lobby') return;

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

    // Мана мага (2.1): видна только классам с ресурсом маны.
    if (this.els.manaBar) {
      const hasMana = Number.isFinite(p.maxMana) && p.maxMana > 0;
      if (hasMana !== this._manaVisible) {
        this._manaVisible = hasMana;
        this.els.manaBar.classList.toggle('hidden', !hasMana);
      }
      if (hasMana) {
        const manaRatio = p.maxMana > 0 ? p.mana / p.maxMana : 0;
        this._setScale('mana', this.els.manaFill, manaRatio);
        const total = Math.round(p.maxMana);
        const cur = Math.max(0, Math.round(Number.isFinite(p.mana) ? p.mana : 0));
        const stateLabel = p.manaExhausted ? ' · истощение' : p.empowered ? ' · усиление' : '';
        this._setText('manaText', this.els.manaText, `${cur} / ${total}${stateLabel}`);
        const barState = p.manaExhausted ? 'exhausted' : p.empowered ? 'empowered' : 'normal';
        if (this._manaState !== barState) {
          this._manaState = barState;
          this.els.manaBar.dataset.state = barState;
        }
      }
      if (p.mageElement && this.els.manaBar) {
        if (this._manaElement !== p.mageElement) {
          this._manaElement = p.mageElement;
          this.els.manaBar.dataset.element = p.mageElement;
        }
      }
    }

    // Волна, цель, время, убийства
    const endless = g.mode === 'endless' || (g.mode === 'chaos' && !!g.endless);
    const chaos = g.mode === 'chaos';
    let waveText;
    if (endless && chaos) waveText = `Волна ${g.wave} · Chaos + Endless`;
    else if (endless) waveText = `Волна ${g.wave} · Endless`;
    else if (chaos) waveText = `Волна ${clamp(g.wave, 1, FINAL_WAVE)} / ${FINAL_WAVE} · Chaos`;
    else waveText = `Волна ${clamp(g.wave, 1, FINAL_WAVE)} / ${FINAL_WAVE}`;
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
    const upcoming = getUpcomingBoss(g.wave, endless ? 'endless' : g.mode);
    let bossPreview;
    if (upcoming) {
      bossPreview = `Следующий босс: ${upcoming.name} · волна ${upcoming.wave}`;
    } else {
      bossPreview = endless ? 'Боссы каждые 5 волн' : 'Финальный босс повержен';
    }
    this._setText('bossPreview', this.els.hudBossPreview, bossPreview);
    this._setText('time', this.els.hudTime, formatTime(g.time));
    this._setText('kills', this.els.hudKills, String(g.kills));

    // Сетевой индикатор
    if (this.els.hudNetDot && this.els.hudNetLabel) {
      const inNet = !!g.net;
      this.els.hudNetDot.classList.toggle('hidden', !inNet);
      this.els.hudNetLabel.classList.toggle('hidden', !inNet);
      if (inNet) {
        const n = g.netClient?.room?.players?.length;
        const role = g.isNetGuest ? 'Гость' : 'Хост';
        this.els.hudNetLabel.textContent = n ? `${role} · ${n} игр.` : role;
      }
    }

    // Chaos-событие
    if (this.els.hudChaos) {
      const ch = g.mode === 'chaos' ? g.chaos : null;
      const showChaos = !!(ch && ch.current && ch.phase !== 'idle');
      this.els.hudChaos.classList.toggle('hidden', !showChaos);
      if (showChaos) {
        const ev = ch.current;
        const warning = ch.phase === 'warning';
        const total = warning ? ev.warning : ev.duration;
        this.els.hudChaos.dataset.phase = warning ? 'warning' : 'active';
        this._setText('chaosIcon', this.els.hudChaosIcon, ev.icon || '✦');
        this._setText(
          'chaosName',
          this.els.hudChaosName,
          `${warning ? 'Скоро' : 'Хаос'}: ${ev.name}`
        );
        this._setText('chaosTimer', this.els.hudChaosTimer, `${Math.max(0, ch.phaseTimer).toFixed(1)} с`);
        this._setScale('chaosFill', this.els.hudChaosFill, total > 0 ? ch.phaseTimer / total : 0);
      }
    }

    // Полоса босса
    const boss = g.boss && !g.boss.dead ? g.boss : null;
    const showBoss = !!boss && (g.state === 'playing' || g.state === 'paused' || g.state === 'upgrade' || g.state === 'defeat');
    if (showBoss !== this._bossVisible) {
      this._bossVisible = showBoss;
      this.els.bossBar?.classList.toggle('hidden', !showBoss);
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

  // ============================================================ AI CHAOS DIRECTOR
  _updateDirectorCharCount() {
    const input = this.els.directorPromptInput;
    const limit = Number(this._directorRun?.promptMaxLength) || 500;
    if (this.els.directorCharCount) {
      this.els.directorCharCount.textContent = `${(input?.value || '').length} / ${limit}`;
    }
  }

  setDirectorError(text) {
    if (this.els.directorError) this.els.directorError.textContent = text || '';
  }

  _clearDirectorFocusTimer() {
    if (this._directorFocusTimer) {
      clearTimeout(this._directorFocusTimer);
      this._directorFocusTimer = null;
    }
  }

  _scheduleDirectorFocus() {
    this._clearDirectorFocusTimer();
    this._directorFocusTimer = setTimeout(() => {
      this._directorFocusTimer = null;
      if (!this._directorNeedFocus) return;
      const input = this.els.directorPromptInput;
      const overlay = this.els.ovDirector;
      if (!input || !overlay || overlay.classList.contains('hidden')) return;
      if (input.disabled || this._directorSubmitted) return;
      input.focus({ preventScroll: true });
      if (document.activeElement === input) this._directorNeedFocus = false;
    }, 60);
  }

  showDirectorPrompt(run, opts = {}) {
    this._directorPending = null;
    this._directorRun = run || {};
    this._directorSubmitted = false;
    this._directorOpts = opts;
    this._directorNeedFocus = true;
    this._clearDirectorFocusTimer();
    this.hideDirectorResult();
    this.setDirectorError('');
    const overlay = this.els.ovDirector;
    if (!overlay) return;
    overlay.classList.remove('hidden');
    const input = this.els.directorPromptInput;
    const btn = this.els.btnDirectorSubmit;
    const limit = Number(run?.promptMaxLength) || 500;
    if (input) {
      input.value = '';
      input.maxLength = limit;
      input.disabled = false;
    }
    if (btn) {
      btn.disabled = false;
      const label = btn.querySelector('.btn-text');
      if (label) label.textContent = 'Отправить идею';
    }
    if (this.els.directorForm) this.els.directorForm.classList.remove('hidden');
    if (this.els.directorTitle) {
      this.els.directorTitle.textContent = opts.isHost ? 'Придумайте хаос для забега' : 'Предложите идею для Хаоса';
    }
    this._updateDirectorCharCount();
    this.updateDirectorPrompt(run || {}, opts);
  }

  updateDirectorPrompt(run, opts = {}) {
    if (!run) return;
    this._directorRun = run;
    const participants = Array.isArray(run.participants) ? run.participants : [];
    const cont = this.els.directorParticipants;
    if (cont) {
      cont.replaceChildren();
      for (const p of participants) {
        const row = makeEl('div', 'director-participant');
        const shortId = String(p.id || '').slice(0, 8);
        row.append(makeEl('span', 'director-participant-name', `${p.name || 'Игрок'} · ${shortId}`));
        let status = 'ждём идею';
        if (p.submitted) status = '✓ идея принята';
        else if (p.left) status = 'вышел';
        row.append(makeEl('span', `director-participant-status${p.submitted ? ' done' : p.left ? ' left' : ''}`, status));
        cont.appendChild(row);
      }
    }

    const connecting = run.state === 'connecting' || opts.connecting;
    const processing = run.state === 'processing';
    const collecting = run.state === 'collecting' || !run.state;
    if (this.els.directorStatus) {
      if (connecting) {
        this.els.directorStatus.textContent = 'Связь с сервером…';
      } else if (processing) {
        this.els.directorStatus.textContent = 'AI смешивает идеи игроков…';
      } else if (collecting) {
        const submitted = Number.isFinite(run.submittedCount) ? run.submittedCount : participants.filter((p) => p.submitted).length;
        const total = participants.length;
        const pending = Number.isFinite(run.pendingCount) ? run.pendingCount : Math.max(0, total - submitted);
        const wait = Number.isFinite(run.waitMs) ? Math.round(run.waitMs / 1000) : 12;
        this.els.directorStatus.textContent = `Идей получено: ${submitted} / ${total}. Ждём ещё: ${pending}. Обработка начнётся сразу после всех идей или через ${wait} с.`;
      } else {
        this.els.directorStatus.textContent = 'Забег уже обработан.';
      }
    }

    const submittedSelf = !!opts.submitted || this._directorSubmitted;
    if (submittedSelf) this._directorSubmitted = true;
    const editable = collecting && !connecting && !processing && !submittedSelf;
    const input = this.els.directorPromptInput;
    const btn = this.els.btnDirectorSubmit;
    if (input) input.disabled = !editable;
    if (btn) {
      btn.disabled = !editable || !!this._directorPending;
      const label = btn.querySelector('.btn-text');
      if (label) label.textContent = submittedSelf ? 'Идея отправлена' : 'Отправить идею';
    }
    if (editable && this._directorNeedFocus) this._scheduleDirectorFocus();
    else if (!editable) this._clearDirectorFocusTimer();
  }

  hideDirectorPrompt(instant = false) {
    this._directorPending = null;
    this._directorNeedFocus = false;
    this._clearDirectorFocusTimer();
    if (this.els.ovDirector) this.els.ovDirector.classList.add('hidden');
    const input = this.els.directorPromptInput;
    if (input && document.activeElement === input) input.blur();
    this._directorRun = null;
    this._directorSubmitted = false;
    this.setDirectorError('');
    if (instant) this.hideDirectorResult();
  }

  onDirectorResult(result, _ev) {
    if (!result) return;
    this.hideDirectorPrompt(false);
    const box = this.els.directorResult;
    if (!box) return;
    const isAi = result.aiGenerated === true;
    const isMock = result.source === 'mock' || result.provider === 'mock';
    if (this.els.directorResultBadge) {
      this.els.directorResultBadge.textContent = isAi
        ? `AI · ${result.provider || 'provider'}`
        : isMock
          ? 'Mock-режим · не AI'
          : 'Запасной сценарий · не AI';
      this.els.directorResultBadge.dataset.source = isAi ? 'ai' : isMock ? 'mock' : 'fallback';
    }
    if (this.els.directorResultTitle) this.els.directorResultTitle.textContent = result.title || 'Хаос';
    if (this.els.directorResultDesc) {
      const reasons = {
        ai_unavailable: 'ИИ недоступен',
        ai_disabled: 'ИИ отключён',
        missing_key: 'не задан API-ключ',
        quota_exhausted: 'исчерпана квота',
        timeout: 'таймаут ИИ',
        invalid_json: 'некорректный JSON от ИИ',
        invalid_output: 'ответ ИИ не прошёл проверку',
        provider_error: 'ошибка провайдера',
        provider_auth: 'ошибка авторизации провайдера',
        output_too_large: 'слишком большой ответ ИИ',
        network_unavailable: 'нет связи с сервером',
        processing_error: 'ошибка обработки',
      };
      const reason = result.fallbackReason ? reasons[result.fallbackReason] || result.fallbackReason : '';
      this.els.directorResultDesc.textContent = `${result.description || ''}${reason ? ` (${reason})` : ''}`;
    }
    const effectsCont = this.els.directorResultEffects;
    if (effectsCont) {
      effectsCont.replaceChildren();
      for (const eff of Array.isArray(result.effects) ? result.effects : []) {
        const row = makeEl('div', 'director-effect');
        row.append(
          makeEl('span', 'director-effect-icon', eff.icon || '✦'),
          makeEl('span', 'director-effect-name', eff.name || eff.id),
          makeEl('span', 'director-effect-duration', `${Math.round(eff.duration || 0)} с`)
        );
        effectsCont.appendChild(row);
      }
    }
    const mixCont = this.els.directorResultMix;
    if (mixCont) {
      mixCont.replaceChildren();
      for (const note of Array.isArray(result.mix) ? result.mix.slice(0, 6) : []) {
        mixCont.appendChild(makeEl('li', '', note));
      }
    }
    box.classList.remove('hidden');
    if (this._directorResultTimer) clearTimeout(this._directorResultTimer);
    this._directorResultTimer = setTimeout(() => this.hideDirectorResult(), 16000);
  }

  hideDirectorResult() {
    if (this._directorResultTimer) {
      clearTimeout(this._directorResultTimer);
      this._directorResultTimer = null;
    }
    this.els.directorResult?.classList.add('hidden');
  }

  getDirectorPrompt() {
    return this.els.directorPromptInput?.value || '';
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

  updateVolumeControls(volume) {
    const pct = Math.round(clamp(Number.isFinite(volume) ? volume : 0.7, 0, 1) * 100);
    for (const [inputId, valueId] of [
      ['volume-menu', 'volume-menu-value'],
      ['volume-pause', 'volume-pause-value'],
    ]) {
      const input = $(inputId);
      const value = $(valueId);
      if (input) input.value = String(pct);
      if (value) value.textContent = `${pct}%`;
    }
  }

  updateMenuRecords(records, endlessRecords, chaosRecords) {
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
    const chaosEl = this.els.menuChaosRecords;
    if (chaosEl) {
      if (chaosRecords && chaosRecords.eventsSurvived > 0) {
        chaosEl.textContent = `Chaos Mode — событий пережито: ${chaosRecords.eventsSurvived} · лучшая волна: ${chaosRecords.bestWave}`;
      } else {
        chaosEl.textContent = 'Chaos Mode — событий пережито: 0';
      }
    }
  }
}

function hexToRgb(hex) {
  if (typeof hex !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(hex)) return '147, 197, 253';
  const n = parseInt(hex.slice(1), 16);
  return `${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}`;
}
