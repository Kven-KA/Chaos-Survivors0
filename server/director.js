// AI Chaos Director — серверный менеджер забегов (только Chaos Mode + Endless).
//
// Состояние каждого забега хранится в памяти процесса (как и комнаты):
//   runId, участники (id/name/submitted/left/prompt), статус, результат,
//   активные модификаторы и причина fallback.
// Сервер сам выводит игрока из socket.id (клиентские playerId игнорируются),
// проверяет членство/режим, принимает ровно одну неизменяемую идею на игрока
// за забег, один раз обрабатывает забег (AI или fallback) и рассылает
// одинаковый канонический результат всем участникам.

import { randomUUID } from 'node:crypto';
import {
  DIRECTOR_LIMITS,
  sanitizeDirectorPrompt,
  validateDirectorOutput,
  composeDirectorResult,
  buildFallbackResult,
  isDirectorMode,
} from '../public/js/game/director.js';

export class DirectorError extends Error {
  constructor(code, message) {
    super(message || code);
    this.name = 'DirectorError';
    this.code = code;
  }
}

export const DIRECTOR_RUN_DEFAULTS = {
  waitMs: 12000,
  minWaitMs: 1000,
  maxWaitMs: 60000,
  maxRuns: 300,
};

function clampWait(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return DIRECTOR_RUN_DEFAULTS.waitMs;
  return Math.min(DIRECTOR_RUN_DEFAULTS.maxWaitMs, Math.max(DIRECTOR_RUN_DEFAULTS.minWaitMs, Math.round(n)));
}

export class DirectorManager {
  constructor(opts = {}) {
    this.ai = opts.ai || null;
    this.now = typeof opts.now === 'function' ? opts.now : () => Date.now();
    this.runIdFactory =
      typeof opts.runIdFactory === 'function'
        ? opts.runIdFactory
        : () => `run_${Date.now().toString(36)}_${randomUUID().slice(0, 8)}`;
    const envWait = opts.env?.DIRECTOR_WAIT_MS;
    this.defaultWaitMs =
      opts.waitMs !== undefined ? clampWait(opts.waitMs) : clampWait(envWait ?? DIRECTOR_RUN_DEFAULTS.waitMs);
    this.maxRuns = Number.isFinite(opts.maxRuns) ? Math.max(10, opts.maxRuns) : DIRECTOR_RUN_DEFAULTS.maxRuns;
    this.onUpdate = typeof opts.onUpdate === 'function' ? opts.onUpdate : () => {};
    this.onResult = typeof opts.onResult === 'function' ? opts.onResult : () => {};
    this.runs = new Map();
    this._seq = 0;
    this.processCalls = 0;
  }

  _nextRunId() {
    for (let i = 0; i < 20; i++) {
      this._seq += 1;
      const id = String(this.runIdFactory(this._seq) || '').slice(0, 80);
      if (id && !this.runs.has(id)) return id;
    }
    return `run_${this.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  }

  _cleanup() {
    if (this.runs.size < this.maxRuns) return;
    for (const [id, run] of this.runs) {
      if (run.state === 'ready' || run.state === 'fallback' || run.state === 'cancelled') {
        this.runs.delete(id);
        if (this.runs.size < this.maxRuns) break;
      }
    }
  }

  // Создаёт новый забег. Разрешён только для Chaos Mode + Endless.
  startRun({ mode = 'chaos', endless = false, code = null, participants = [], waitMs } = {}) {
    if (!isDirectorMode(mode, endless)) {
      throw new DirectorError('director_mode_required', 'AI Chaos Director доступен только в Chaos Mode + Endless');
    }
    const seen = new Set();
    const order = [];
    const map = new Map();
    for (const p of Array.isArray(participants) ? participants : []) {
      const id = String(p?.id ?? '').slice(0, 64);
      if (!id || seen.has(id)) continue;
      seen.add(id);
      order.push(id);
      map.set(id, {
        id,
        name: String(p?.name || 'Выживший').slice(0, 24),
        submitted: false,
        left: false,
        prompt: null,
        submittedAt: null,
      });
    }
    if (!order.length) {
      throw new DirectorError('no_participants', 'В забеге нет активных участников');
    }

    this._cleanup();
    const run = {
      id: this._nextRunId(),
      code: code ? String(code).slice(0, 12) : null,
      mode: 'chaos',
      endless: true,
      createdAt: this.now(),
      state: 'collecting',
      order,
      participants: map,
      waitMs: waitMs !== undefined ? clampWait(waitMs) : this.defaultWaitMs,
      deadlineAt: 0,
      timer: null,
      trigger: null,
      result: null,
      activeModifiers: null,
      processedAt: null,
      resultCached: false,
      broadcastDone: false,
      processPromise: null,
      submissionsAtProcess: 0,
    };
    run.deadlineAt = run.createdAt + run.waitMs;
    this.runs.set(run.id, run);
    run.timer = setTimeout(() => {
      run.timer = null;
      void this._process(run.id, 'timer');
    }, run.waitMs);
    run.timer.unref?.();

    const state = this.publicState(run);
    this._emitUpdate(run);
    return state;
  }

  _getRun(runId) {
    const run = this.runs.get(String(runId || ''));
    if (!run) throw new DirectorError('run_not_found', 'Забег Director не найден');
    return run;
  }

  _pending(run) {
    let count = 0;
    for (const p of run.participants.values()) {
      if (!p.submitted && !p.left) count += 1;
    }
    return count;
  }

  _submitted(run) {
    let count = 0;
    for (const p of run.participants.values()) if (p.submitted) count += 1;
    return count;
  }

  publicState(run) {
    const participants = run.order.map((id) => {
      const p = run.participants.get(id);
      return {
        id: p.id,
        name: p.name,
        submitted: p.submitted,
        left: p.left,
        submittedAt: p.submittedAt,
      };
    });
    const state = {
      runId: run.id,
      mode: run.mode,
      endless: true,
      state: run.state,
      code: run.code,
      createdAt: run.createdAt,
      deadlineAt: run.deadlineAt,
      waitMs: run.waitMs,
      promptMaxLength: DIRECTOR_LIMITS.promptMaxLength,
      participants,
      submittedCount: this._submitted(run),
      pendingCount: this._pending(run),
      trigger: run.trigger,
      result: run.result || null,
      activeModifiers: run.activeModifiers ? { ...run.activeModifiers } : null,
      fallback:
        run.result && run.state === 'fallback'
          ? {
              reason: run.result.fallbackReason || 'ai_unavailable',
              provider: run.result.provider || 'fallback',
            }
          : null,
    };
    return state;
  }

  _emitUpdate(run) {
    try {
      this.onUpdate(run, this.publicState(run));
    } catch {
      /* обработчик обновлений не должен ломать забег */
    }
  }

  // Подача идеи. playerId ВСЕГДА берётся сервером из socket.id.
  submit({ runId, playerId, prompt } = {}) {
    const run = this._getRun(runId);
    if (run.state !== 'collecting') {
      throw new DirectorError('run_processed', run.state === 'processing' ? 'Идеи уже обрабатываются' : 'Забег уже обработан');
    }
    const id = String(playerId ?? '');
    const participant = run.participants.get(id);
    if (!participant) throw new DirectorError('not_participant', 'Вы не участник этого забега');
    if (participant.submitted) throw new DirectorError('already_submitted', 'Идея уже отправлена');
    if (participant.left) throw new DirectorError('player_left', 'Игрок покинул забег');
    const clean = sanitizeDirectorPrompt(prompt);
    if (!clean.ok) {
      const messages = {
        bad_prompt: 'Идея должна быть текстом',
        prompt_empty: 'Введите идею для Хаоса',
        prompt_too_long: `Идея слишком длинная (максимум ${DIRECTOR_LIMITS.promptMaxLength} символов)`,
        prompt_control_chars: 'Идея содержит недопустимые символы',
        prompt_rejected: 'Идея содержит подозрительные инструкции или разметку',
      };
      throw new DirectorError(clean.error, messages[clean.error] || 'Некорректная идея');
    }
    participant.prompt = clean.prompt;
    participant.submitted = true;
    participant.submittedAt = this.now();

    let processing = null;
    if (this._pending(run) === 0) {
      // Запускаем обработку до снятия публичного состояния, чтобы клиент
      // сразу увидел state='processing', а не устаревший collecting.
      processing = this._process(run.id, 'all_submitted');
    } else {
      this._emitUpdate(run);
    }
    return { run: this.publicState(run), processing };
  }

  // Игрок отключился/вышел: поданная идея сохраняется, неподанная — нет.
  markPlayerLeft(playerId, code = null) {
    const id = String(playerId ?? '');
    const affected = [];
    for (const run of this.runs.values()) {
      if (run.state !== 'collecting') continue;
      if (code && run.code && run.code !== code) continue;
      const participant = run.participants.get(id);
      if (!participant || participant.left) continue;
      participant.left = true;
      affected.push(run);
      if (this._pending(run) === 0) {
        void this._process(run.id, 'remaining_submitted');
      } else {
        this._emitUpdate(run);
      }
    }
    return affected;
  }

  getRunMeta(runId) {
    const run = this.runs.get(String(runId || ''));
    if (!run) return null;
    return { runId: run.id, code: run.code, state: run.state };
  }

  // Очищает все незавершённые таймеры при остановке сервера.
  shutdown() {
    for (const run of this.runs.values()) {
      if (run.timer) {
        clearTimeout(run.timer);
        run.timer = null;
      }
    }
  }

  // Новый solo-забег того же сокета отменяет его незавершённый старый забег.
  cancelActiveForPlayer(playerId) {
    const id = String(playerId ?? '');
    let cancelled = 0;
    for (const run of this.runs.values()) {
      if (run.code || (run.state !== 'collecting' && run.state !== 'processing')) continue;
      if (!run.participants.has(id)) continue;
      if (run.timer) {
        clearTimeout(run.timer);
        run.timer = null;
      }
      run.state = 'cancelled';
      cancelled += 1;
    }
    return cancelled;
  }

  cancelRoom(code) {
    const normalized = String(code || '');
    let cancelled = 0;
    for (const run of this.runs.values()) {
      if (!run.code || run.code !== normalized) continue;
      if (run.state !== 'collecting' && run.state !== 'processing') continue;
      if (run.timer) {
        clearTimeout(run.timer);
        run.timer = null;
      }
      run.state = 'cancelled';
      cancelled += 1;
    }
    return cancelled;
  }

  // Однократная обработка забега. Повторные вызовы возвращают кэш.
  async _process(runId, trigger = 'timer') {
    const run = this.runs.get(String(runId || ''));
    if (!run) return null;
    if (run.processPromise) return run.processPromise;
    if (run.state === 'cancelled') return null;
    if (run.state !== 'collecting') return run.result;

    run.state = 'processing';
    run.trigger = trigger;
    if (run.timer) {
      clearTimeout(run.timer);
      run.timer = null;
    }
    run.processPromise = this._runProcessing(run);
    try {
      return await run.processPromise;
    } finally {
      run.processPromise = null;
    }
  }

  async _runProcessing(run) {
    this.processCalls += 1;
    const used = [];
    for (const id of run.order) {
      const p = run.participants.get(id);
      if (p.submitted && p.prompt) used.push({ name: p.name, prompt: p.prompt });
    }
    run.submissionsAtProcess = used.length;
    this._emitUpdate(run);

    let result = null;
    let state = 'fallback';
    try {
      let outcome = null;
      if (!used.length) {
        // Ни одной идеи не получено: не тратим запрос к ИИ, сразу
        // детерминированный запасной сценарий.
        outcome = { ok: false, reason: 'no_prompts', provider: 'none' };
      } else if (this.ai && typeof this.ai.generate === 'function') {
        outcome = await this.ai.generate({
          runId: run.id,
          players: used,
          game: { mode: 'chaos', endless: true },
        });
      } else {
        outcome = { ok: false, reason: 'ai_unavailable', provider: 'none' };
      }

      if (outcome && outcome.ok && outcome.output) {
        // Ответ уже прошёл validateDirectorOutput в сервисе; повторная
        // валидация защищает от кастомных/тестовых адаптеров.
        const validated = validateDirectorOutput(outcome.output);
        if (validated) {
          const aiGenerated = outcome.aiGenerated !== false && outcome.provider !== 'mock';
          result = composeDirectorResult(validated, {
            source: aiGenerated ? 'ai' : 'mock',
            aiGenerated,
            provider: outcome.provider || 'ai',
          });
          if (result) state = 'ready';
        }
      }
      if (!result) {
        const reason = outcome?.reason || 'invalid_output';
        const prompts = used.map((p) => p.prompt);
        result = buildFallbackResult(prompts, reason);
        state = 'fallback';
      }
    } catch {
      result = buildFallbackResult(
        used.map((p) => p.prompt),
        'processing_error'
      );
      state = 'fallback';
    }

    if (run.state === 'cancelled') return null;

    result.runId = run.id;
    result.submittedCount = used.length;
    result.participantCount = run.order.length;
    run.result = result;
    run.activeModifiers = result.modifiers ? { ...result.modifiers } : null;
    run.state = state;
    run.processedAt = this.now();
    run.resultCached = true;
    run.broadcastDone = true;

    this._emitUpdate(run);
    try {
      this.onResult(run, result);
    } catch {
      /* ошибка рассылки не должна ломать кэш результата */
    }
    return result;
  }

  // Состояние + кэшированный результат; доступно только участнику забега.
  getState({ runId, playerId } = {}) {
    const run = this._getRun(runId);
    const id = String(playerId ?? '');
    if (!run.participants.has(id)) throw new DirectorError('not_participant', 'Вы не участник этого забега');
    return { run: this.publicState(run), result: run.result || null };
  }

  getRunForRoom(code) {
    let latest = null;
    for (const run of this.runs.values()) {
      if (run.code === code && (!latest || run.createdAt >= latest.createdAt)) latest = run;
    }
    return latest ? this.publicState(latest) : null;
  }

  runCount() {
    return this.runs.size;
  }
}
