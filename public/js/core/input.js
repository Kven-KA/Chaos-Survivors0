// Ввод: клавиатура (WASD/стрелки), мышь (прицел + ЛКМ), два виртуальных
// джойстика для сенсорных экранов (мультитач через Pointer Events).

import { clamp } from './utils.js';

const MOVE_KEYS = new Set([
  'KeyW', 'KeyA', 'KeyS', 'KeyD',
  'ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight',
]);

export class Input {
  constructor(game) {
    this.game = game;
    this.canvas = null;
    this.keys = new Set();
    this.mouse = { cx: 0, cy: 0, down: false, moved: false };
    this.moveStick = this.makeStick();
    this.aimStick = this.makeStick();
    this._stickCleanups = [];
    this._attached = false;
  }

  makeStick() {
    return { active: false, pointerId: null, x: 0, y: 0, len: 0, cx: 0, cy: 0, release: null };
  }

  attach(canvas) {
    this.canvas = canvas;
    if (this._attached) return;
    this._attached = true;

    // Сенсорные устройства сразу показывают джойстики; на гибридах —
    // после первого касания экрана.
    if (typeof window !== 'undefined' && window.matchMedia) {
      if (window.matchMedia('(pointer: coarse)').matches) {
        document.body.classList.add('touch');
      }
    }

    window.addEventListener('keydown', (e) => this.onKeyDown(e));
    window.addEventListener('keyup', (e) => this.onKeyUp(e));
    window.addEventListener('blur', () => this.reset());

    window.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'mouse' || e.pointerType === undefined) {
        this.mouse.cx = e.clientX;
        this.mouse.cy = e.clientY;
        this.mouse.moved = true;
      }
    });

    window.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch') {
        document.body.classList.add('touch');
        return;
      }
      if (e.pointerType === 'mouse' || e.pointerType === undefined) {
        this.mouse.cx = e.clientX;
        this.mouse.cy = e.clientY;
        this.mouse.moved = true;
        if (e.button === 0 && e.target === canvas) {
          this.mouse.down = true;
        }
      }
    });

    window.addEventListener('pointerup', (e) => {
      if (e.pointerType === 'mouse' || e.pointerType === undefined) {
        if (e.button === 0) this.mouse.down = false;
      }
    });

    window.addEventListener('pointercancel', (e) => {
      if (e.pointerType === 'mouse' || e.pointerType === undefined) this.mouse.down = false;
    });

    canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    this.setupJoystick('stick-move-zone', 'stick-move', 'stick-move-knob', this.moveStick);
    this.setupJoystick('stick-aim-zone', 'stick-aim', 'stick-aim-knob', this.aimStick);
  }

  onKeyDown(e) {
    const target = e.target;
    const tag = target && target.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) return;

    if (MOVE_KEYS.has(e.code)) {
      this.keys.add(e.code);
      if (this.game && this.game.state === 'playing') e.preventDefault();
      return;
    }

    if (e.repeat) return;
    if (this.game && typeof this.game.handleHotkey === 'function') {
      this.game.handleHotkey(e);
    }
  }

  onKeyUp(e) {
    this.keys.delete(e.code);
  }

  setupJoystick(zoneId, baseId, knobId, stick) {
    const zone = document.getElementById(zoneId);
    const base = document.getElementById(baseId);
    const knob = document.getElementById(knobId);
    if (!zone || !base || !knob) return;

    const maxRadius = () => Math.max(28, base.offsetWidth * 0.33);

    const updateKnob = (dx, dy) => {
      knob.style.transform = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)`;
    };

    const release = () => {
      if (!stick.active && stick.pointerId === null) return;
      const pid = stick.pointerId;
      stick.active = false;
      stick.pointerId = null;
      stick.x = 0;
      stick.y = 0;
      stick.len = 0;
      knob.style.transform = 'translate(0px, 0px)';
      base.classList.remove('active');
      base.style.left = '';
      base.style.top = '';
      base.style.transform = '';
      if (pid !== null) {
        try {
          if (zone.hasPointerCapture(pid)) zone.releasePointerCapture(pid);
        } catch {
          /* pointer уже отпущен */
        }
      }
    };
    stick.release = release;

    zone.addEventListener('pointerdown', (e) => {
      if (stick.active) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      e.preventDefault();
      stick.active = true;
      stick.pointerId = e.pointerId;
      stick.x = 0;
      stick.y = 0;
      stick.len = 0;
      stick.cx = e.clientX;
      stick.cy = e.clientY;

      const rect = zone.getBoundingClientRect();
      const lx = clamp(e.clientX - rect.left, 56, Math.max(56, rect.width - 56));
      const ly = clamp(e.clientY - rect.top, 56, Math.max(56, rect.height - 56));
      base.style.left = `${lx}px`;
      base.style.top = `${ly}px`;
      base.style.transform = 'translate(-50%, -50%) scale(1.04)';
      base.classList.add('active');
      updateKnob(0, 0);

      try {
        zone.setPointerCapture(e.pointerId);
      } catch {
        /* не критично */
      }
    });

    zone.addEventListener('pointermove', (e) => {
      if (!stick.active || e.pointerId !== stick.pointerId) return;
      e.preventDefault();
      let dx = e.clientX - stick.cx;
      let dy = e.clientY - stick.cy;
      const maxR = maxRadius();
      const len = Math.hypot(dx, dy);
      if (len > maxR) {
        dx = (dx / len) * maxR;
        dy = (dy / len) * maxR;
      }
      updateKnob(dx, dy);
      stick.x = dx / maxR;
      stick.y = dy / maxR;
      stick.len = Math.min(1, len / maxR);
    });

    const onEnd = (e) => {
      if (e.pointerId !== stick.pointerId) return;
      release();
    };
    zone.addEventListener('pointerup', onEnd);
    zone.addEventListener('pointercancel', onEnd);
    zone.addEventListener('lostpointercapture', onEnd);
  }

  // Вектор движения (нормированный, с аналоговой силой для стика).
  getMove() {
    const st = this.moveStick;
    if (st.active) {
      const len = Math.hypot(st.x, st.y);
      if (len > 0.16) {
        const mag = clamp((len - 0.12) / 0.82, 0, 1);
        return { x: (st.x / len) * mag, y: (st.y / len) * mag, stick: true };
      }
      return { x: 0, y: 0, stick: true };
    }

    let x = 0;
    let y = 0;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) x -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) x += 1;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) y -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) y += 1;
    const len = Math.hypot(x, y);
    if (len > 1) {
      x /= len;
      y /= len;
    }
    return { x, y, stick: false };
  }

  isAimStickFiring() {
    const as = this.aimStick;
    return as.active && Math.hypot(as.x, as.y) > 0.28;
  }

  // Возвращает {angle, firing, ...} либо null, если направление не задано.
  // Для мага дополнительно отдаёт точку прицела в мире (мышь) либо
  // направление/отклонение стика, а также признак удержания способности.
  getAim(player, camera) {
    const as = this.aimStick;
    if (as.active) {
      const len = Math.hypot(as.x, as.y);
      if (len > 0.28) {
        const stickLen = Math.min(1, len);
        return {
          angle: Math.atan2(as.y, as.x),
          firing: true,
          stick: true,
          stickLen,
          // Удержание правого стика — это и есть удержание способности мага.
          empower: true,
        };
      }
    }

    if (this.mouse.moved && this.canvas && camera && typeof camera.screenToWorld === 'function') {
      const rect = this.canvas.getBoundingClientRect();
      const sx = this.mouse.cx - rect.left;
      const sy = this.mouse.cy - rect.top;
      const world = camera.screenToWorld(sx, sy);
      const angle = Math.atan2(world.y - player.y, world.x - player.x);
      return {
        angle,
        firing: this.mouse.down,
        stick: false,
        stickLen: 0,
        empower: this.mouse.down,
        worldX: world.x,
        worldY: world.y,
      };
    }
    return null;
  }

  // Сброс зажатых клавиш/кнопок (при паузе, смене экрана, потере фокуса).
  reset() {
    this.keys.clear();
    this.mouse.down = false;
    if (this.moveStick.release) this.moveStick.release();
    if (this.aimStick.release) this.aimStick.release();
  }
}
