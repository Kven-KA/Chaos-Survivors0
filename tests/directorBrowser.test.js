// Реальные браузерные (CDP) тесты ввода AI Chaos Director.
// Проверяют не только наличие элементов: фокус по клику, ввод/редактирование,
// выделение и буфер обмена, Enter/Shift+Enter, отсутствие перехвата игровыми
// горячими клавишами, переключение режимов/повторное открытие, мобильный ввод
// и полную цепочку: поле -> сервер -> AI-провайдер -> ответ -> UI.
// Внешние зависимости не нужны: используется установленный Chrome/Edge и
// локальный фейковый OpenAI-совместимый endpoint (без реального API-ключа).

import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import {
  findBrowserExecutable,
  getFreePort,
  launchBrowser,
  sleep,
} from './_browserHelpers.js';
import { DIRECTOR_EFFECT_BY_ID } from '../public/js/game/director.js';

const ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const BROWSER = findBrowserExecutable();

function makeEffect(id) {
  const def = DIRECTOR_EFFECT_BY_ID[id];
  return {
    id,
    params: { ...Object.fromEntries(Object.entries(def.params).map(([k, spec]) => [k, spec.default])) },
    duration: Math.min(def.duration[1], Math.max(def.duration[0], 16)),
    periodicity: def.defaultPeriodicity,
  };
}

function makeAiOutput(index) {
  return {
    title: `Комета хаоса ${index}`,
    description: 'Проверка полной цепочки AI Chaos Director.',
    effects: [makeEffect('battle-frenzy'), makeEffect('enemy-frenzy')],
    mix: ['Идея игрока учтена в локальном AI-ответе.'],
  };
}

async function waitForAsync(fn, timeout = 8000, interval = 50) {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    if (await fn()) return true;
    await sleep(interval);
  }
  return false;
}

function startFakeAiServer() {
  const token = crypto.randomUUID();
  const requests = [];
  let counter = 0;
  const server = http.createServer((req, res) => {
    if (req.method !== 'POST' || !String(req.url || '').endsWith('/chat/completions')) {
      res.statusCode = 404;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ error: 'not_found' }));
      return;
    }
    let raw = '';
    req.setEncoding('utf8');
    req.on('data', (chunk) => {
      raw += chunk;
    });
    req.on('end', () => {
      let body = null;
      try {
        body = JSON.parse(raw);
      } catch {
        res.statusCode = 400;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ error: 'bad_json' }));
        return;
      }
      const index = ++counter;
      const output = makeAiOutput(index);
      requests.push({
        index,
        url: req.url,
        method: req.method,
        authOk: req.headers.authorization === `Bearer ${token}`,
        model: body?.model || '',
        messages: Array.isArray(body?.messages) ? body.messages : [],
        output,
      });
      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/json');
      res.end(
        JSON.stringify({
          id: `chatcmpl-local-${index}`,
          object: 'chat.completion',
          choices: [
            {
              index: 0,
              message: { role: 'assistant', content: JSON.stringify(output) },
              finish_reason: 'stop',
            },
          ],
        })
      );
    });
  });
  return { server, token, requests };
}

async function startAppServer(fakeAi, fakeBaseUrl) {
  const port = await getFreePort();
  const stderr = [];
  const env = {
    ...process.env,
    PORT: String(port),
    AI_ENABLED: 'true',
    AI_PROVIDER: 'groq',
    CHAOS_AI_PROVIDER: 'mock',
    AI_API_KEY: fakeAi.token,
    AI_BASE_URL: fakeBaseUrl,
    AI_MODEL: 'browser-fake-model',
    AI_TIMEOUT_MS: '6000',
    DIRECTOR_WAIT_MS: '60000',
  };
  const proc = spawn(process.execPath, ['server.js'], {
    cwd: ROOT,
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });
  proc.stdout.on('data', () => {});
  proc.stderr.on('data', (chunk) => {
    if (stderr.length < 20) stderr.push(String(chunk));
  });
  const baseUrl = `http://127.0.0.1:${port}`;
  const ready = await waitForAsync(async () => {
    if (proc.exitCode !== null) return false;
    try {
      const res = await fetch(`${baseUrl}/api/health`);
      if (!res.ok) return false;
      const data = await res.json();
      return data?.ok === true;
    } catch {
      return false;
    }
  }, 10000);
  if (!ready) {
    try {
      proc.kill();
    } catch {
      /* ignore */
    }
    throw new Error(`test server did not start: ${stderr.join('').slice(0, 500)}`);
  }
  return { port, baseUrl, proc };
}

async function startDirectorFromMenu(cdp, { classSelector = '[data-select-class="archer"]', mobileTap = false } = {}) {
  const click = mobileTap ? cdp.tapSelector : cdp.clickSelector;
  await click('[data-select-mode="chaos"]');
  await sleep(80);
  if (!(await cdp.evaluate(`document.getElementById('chaos-endless-toggle').checked`))) {
    await click('#chaos-endless-toggle');
    await sleep(80);
  }
  assert.equal(
    await cdp.evaluate(`document.getElementById('chaos-endless-toggle').checked`),
    true,
    'Chaos + Endless должен быть включён'
  );
  await click('#btn-play');
  assert.ok(
    await cdp.waitFor(`!document.getElementById('screen-class-select').classList.contains('hidden')`),
    'экран выбора класса не открылся'
  );
  await click(classSelector);
  if (classSelector === '[data-select-class="mage"]') {
    assert.ok(
      await cdp.waitFor(`!document.getElementById('screen-mage-spec').classList.contains('hidden')`),
      'экран выбора стихии мага не открылся'
    );
    await click('[data-select-element="fire"]');
  }
  const opened = await cdp.waitFor(
    `(() => {
      const overlay = document.getElementById('ov-director');
      const input = document.getElementById('director-prompt-input');
      return !!overlay && !overlay.classList.contains('hidden') &&
        !!input && !input.disabled && window.__game?.state === 'director';
    })()`,
    8000
  );
  assert.ok(opened, 'окно AI Chaos Director не открылось');
  const focused = await cdp.waitFor(
    `document.activeElement === document.getElementById('director-prompt-input')`,
    2000
  );
  assert.ok(focused, 'поле ввода Director не получило фокус автоматически');
  return cdp.evaluate(`(() => {
    const input = document.getElementById('director-prompt-input');
    const overlay = document.getElementById('ov-director');
    return {
      value: input.value,
      disabled: input.disabled,
      readOnly: input.readOnly,
      overlayHidden: overlay.classList.contains('hidden'),
      state: window.__game?.state,
    };
  })()`);
}

async function waitForAiResult(cdp, fakeAi, expectedCount) {
  const ok = await cdp.waitFor(
    `window.__game?.state === 'playing' &&
      !document.getElementById('director-result').classList.contains('hidden') &&
      !!window.__game?.director?.result`,
    10000
  );
  const snapshot = await cdp.evaluate(`(() => {
    const input = document.getElementById('director-prompt-input');
    const result = window.__game?.director?.result || null;
    return {
      state: window.__game?.state,
      overlayHidden: document.getElementById('ov-director').classList.contains('hidden'),
      resultHidden: document.getElementById('director-result').classList.contains('hidden'),
      title: document.getElementById('director-result-title').textContent,
      desc: document.getElementById('director-result-desc').textContent,
      badge: document.getElementById('director-result-badge').textContent,
      badgeSource: document.getElementById('director-result-badge').dataset.source || '',
      effectsCount: document.querySelectorAll('#director-result-effects .director-effect').length,
      mix: document.getElementById('director-result-mix').textContent,
      error: document.getElementById('director-error').textContent,
      inputDisabled: input.disabled,
      activeTag: document.activeElement?.tagName || '',
      aigenerated: result?.aiGenerated === true,
      provider: result?.provider || '',
      source: result?.source || '',
    };
  })()`);
  assert.ok(ok, `результат AI не появился: ${JSON.stringify({ snapshot, requests: fakeAi.requests.length })}`);
  assert.equal(fakeAi.requests.length, expectedCount, 'AI-провайдер должен получить ровно один запрос');
  const req = fakeAi.requests[fakeAi.requests.length - 1];
  assert.equal(req.method, 'POST');
  assert.ok(req.url.endsWith('/chat/completions'));
  assert.equal(req.authOk, true, 'запрос к AI должен использовать ключ из окружения сервера');
  assert.equal(req.model, 'browser-fake-model');
  assert.equal(req.messages[0]?.role, 'system');
  assert.equal(snapshot.state, 'playing');
  assert.equal(snapshot.overlayHidden, true, 'оверлей ввода должен закрыться после результата');
  assert.equal(snapshot.resultHidden, false, 'карточка результата должна быть видна');
  assert.equal(snapshot.aigenerated, true);
  assert.equal(snapshot.provider, 'cloud');
  assert.equal(snapshot.source, 'ai');
  assert.match(snapshot.badge, /^AI\b/);
  assert.equal(snapshot.badgeSource, 'ai');
  assert.equal(snapshot.title, req.output.title);
  assert.equal(snapshot.desc, req.output.description);
  assert.ok(snapshot.effectsCount >= 1, 'в UI должны отображаться эффекты хаоса');
  assert.ok(snapshot.mix.includes('Идея игрока учтена в локальном AI-ответе.'));
  assert.equal(snapshot.error, '');
  return { snapshot, req };
}

async function openPage(cdp, baseUrl) {
  await cdp.navigate(baseUrl);
  const ready = await cdp.waitFor(
    `document.readyState === 'complete' && window.__CHAOS_READY__ === true &&
      !!window.__game && !!document.getElementById('btn-play')`,
    8000
  );
  assert.ok(ready, 'страница игры не загрузилась');
}

const suite = BROWSER
  ? test
  : (name, _opts, fn) => test(name, { skip: 'Chrome/Chromium/Edge не найден для браузерных тестов' }, fn);

suite(
  'AI Chaos Director: реальный ввод в браузере (CDP)',
  { timeout: 120000 },
  async (t) => {
    const fakeAi = startFakeAiServer();
    await new Promise((resolve) => fakeAi.server.listen(0, '127.0.0.1', resolve));
    const fakePort = fakeAi.server.address().port;
    const baseFakeUrl = `http://127.0.0.1:${fakePort}/v1`;
    let app = null;
    let browser = null;
    try {
      app = await startAppServer(fakeAi, baseFakeUrl);
      assert.ok(BROWSER, 'браузер не найден');
      browser = await launchBrowser({ executable: BROWSER, width: 1280, height: 900 });
      const cdp = browser;
      const requestsBefore = () => fakeAi.requests.length;
      const resetPageErrors = () => {
        cdp.pageErrors.length = 0;
      };

      await t.test('поле существует, кликабельно, фокусируется, принимает любой текст и редактируется', async () => {
        resetPageErrors();
        await openPage(cdp, app.baseUrl);
        const initial = await startDirectorFromMenu(cdp, { classSelector: '[data-select-class="archer"]' });
        assert.equal(initial.value, '');
        assert.equal(initial.disabled, false);
        assert.equal(initial.readOnly, false);
        assert.equal(initial.overlayHidden, false);

        const geometry = await cdp.evaluate(`(() => {
          const input = document.getElementById('director-prompt-input');
          const r = input.getBoundingClientRect();
          const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
          const cs = getComputedStyle(input);
          return {
            exists: !!input,
            w: r.width,
            h: r.height,
            hitId: hit?.id || '',
            hitTag: hit?.tagName || '',
            userSelect: cs.userSelect,
            webkitUserSelect: cs.webkitUserSelect || '',
            fontSize: cs.fontSize,
            caretColor: cs.caretColor,
            pointerEvents: cs.pointerEvents,
            disabledAttr: input.disabled,
            matchesDisabled: input.matches(':disabled'),
            maxLength: input.maxLength,
          };
        })()`);
        assert.equal(geometry.exists, true);
        assert.ok(geometry.w > 100 && geometry.h > 30, `поле слишком маленькое: ${JSON.stringify(geometry)}`);
        assert.equal(geometry.hitId, 'director-prompt-input');
        assert.equal(geometry.hitTag, 'TEXTAREA');
        assert.equal(geometry.disabledAttr, false);
        assert.equal(geometry.matchesDisabled, false);
        assert.equal(geometry.maxLength, 500);
        assert.equal(geometry.userSelect, 'text');
        assert.equal(geometry.webkitUserSelect, 'text');
        assert.ok(parseFloat(geometry.fontSize) >= 16, `шрифт поля меньше 16px: ${geometry.fontSize}`);
        assert.notEqual(geometry.caretColor, 'rgba(0, 0, 0, 0)');
        assert.notEqual(geometry.caretColor, 'transparent');
        assert.equal(geometry.pointerEvents, 'auto');

        // Прямой клик по полю (реальные mouse-события CDP).
        await cdp.evaluate('document.activeElement.blur()');
        await cdp.clickSelector('#director-prompt-input');
        const focused = await cdp.evaluate(`(() => {
          const input = document.getElementById('director-prompt-input');
          const cs = getComputedStyle(input);
          return {
            activeId: document.activeElement?.id || '',
            activeTag: document.activeElement?.tagName || '',
            collapsed: input.selectionStart === input.selectionEnd,
            caretColor: cs.caretColor,
          };
        })()`);
        assert.equal(focused.activeId, 'director-prompt-input');
        assert.equal(focused.activeTag, 'TEXTAREA');
        assert.equal(focused.collapsed, true);
        assert.notEqual(focused.caretColor, 'rgba(0, 0, 0, 0)');

        // Реальные клавиатурные события: буквы, пробелы, цифры, пунктуация, спецсимволы.
        const ascii = 'Chaos 2026! 50% + @#$/()[]:;,.?_-= "Q" ';
        await cdp.typeText(ascii);
        const unicode = 'Привет, ёЁ — 😈 {test}';
        await cdp.insertText(unicode);
        const expected = ascii + unicode;
        // Обновление участников не должно очищать черновик или сбивать курсор.
        await cdp.evaluate('window.__game.ui.updateDirectorPrompt(window.__game.director.state)');
        const afterType = await cdp.evaluate(`(() => {
          const input = document.getElementById('director-prompt-input');
          return {
            value: input.value,
            count: document.getElementById('director-char-count').textContent,
            focused: document.activeElement === input,
            start: input.selectionStart,
            end: input.selectionEnd,
          };
        })()`);
        assert.equal(afterType.value, expected);
        assert.equal(afterType.focused, true);
        assert.equal(afterType.count, `${expected.length} / 500`);
        assert.equal(afterType.start, expected.length);
        assert.equal(afterType.end, expected.length);

        // Ctrl+A / Ctrl+C / Backspace / Ctrl+V: выделение, копирование, удаление, вставка.
        await cdp.pressShortcut('a');
        let sel = await cdp.evaluate(`(() => {
          const input = document.getElementById('director-prompt-input');
          return { start: input.selectionStart, end: input.selectionEnd, len: input.value.length };
        })()`);
        assert.equal(sel.start, 0);
        assert.equal(sel.end, expected.length);
        await cdp.pressShortcut('c');
        await cdp.pressBackspace();
        assert.equal(
          await cdp.evaluate(`document.getElementById('director-prompt-input').value`),
          '',
          'Backspace должен удалить выделенный текст'
        );
        await cdp.pressShortcut('v');
        await cdp.waitFor("document.getElementById('director-prompt-input').value.length > 0", 1500);
        assert.equal(
          await cdp.evaluate(`document.getElementById('director-prompt-input').value`),
          expected,
          'Ctrl+V должен вставить скопированный текст'
        );

        // Редактирование выделением с клавиатуры и Backspace.
        await cdp.clickSelector('#director-prompt-input');
        await cdp.pressKey('End', 'End', 35);
        for (let i = 0; i < 4; i++) {
          await cdp.pressKey('ArrowLeft', 'ArrowLeft', 37, { modifiers: 8 });
        }
        sel = await cdp.evaluate(`(() => {
          const input = document.getElementById('director-prompt-input');
          return { start: input.selectionStart, end: input.selectionEnd };
        })()`);
        assert.equal(sel.end - sel.start, 4, 'Shift+ArrowLeft должен выделить 4 символа');
        await cdp.typeText('ZZ');
        const edited = expected.slice(0, sel.start) + 'ZZ' + expected.slice(sel.end);
        assert.equal(await cdp.evaluate(`document.getElementById('director-prompt-input').value`), edited);
        await cdp.pressBackspace();
        assert.equal(
          await cdp.evaluate(`document.getElementById('director-prompt-input').value`),
          edited.slice(0, -1)
        );
        await cdp.pressShortcut('a');
        await cdp.pressBackspace();
        const cleared = await cdp.evaluate(`(() => {
          const input = document.getElementById('director-prompt-input');
          return {
            value: input.value,
            count: document.getElementById('director-char-count').textContent,
            focused: document.activeElement === input,
            disabled: input.disabled,
          };
        })()`);
        assert.equal(cleared.value, '');
        assert.equal(cleared.count, '0 / 500');
        assert.equal(cleared.focused, true);
        assert.equal(cleared.disabled, false);
        assert.deepEqual(cdp.pageErrors, []);
      });

      await t.test('Shift+Enter делает перенос, Enter отправляет, горячие клавиши игры не перехватывают ввод, ответ AI приходит в UI', async () => {
        resetPageErrors();
        await openPage(cdp, app.baseUrl);
        await startDirectorFromMenu(cdp, { classSelector: '[data-select-class="archer"]' });
        const beforeCount = requestsBefore();

        // Пустой Enter показывает ошибку и не отправляет запрос.
        await cdp.clickSelector('#director-prompt-input');
        await cdp.pressEnter();
        await cdp.waitFor(`document.getElementById('director-error').textContent.trim().length > 0`, 2000);
        const emptyState = await cdp.evaluate(`(() => {
          const input = document.getElementById('director-prompt-input');
          return {
            error: document.getElementById('director-error').textContent,
            state: window.__game?.state,
            disabled: input.disabled,
            buttonDisabled: document.getElementById('btn-director-submit').disabled,
            focused: document.activeElement === input,
          };
        })()`);
        assert.ok(emptyState.error.length > 0, 'пустая отправка должна показать ошибку');
        assert.equal(emptyState.state, 'director');
        assert.equal(emptyState.disabled, false);
        assert.equal(emptyState.buttonDisabled, false, 'кнопка должна снова стать доступной после ошибки');
        assert.equal(emptyState.focused, true);
        assert.equal(requestsBefore(), beforeCount, 'пустой ввод не должен уходить в AI');

        // Буквы-хоткеи игры (WASD/P/M/1/2) вводятся как текст и не управляют игрой.
        const audioBefore = await cdp.evaluate(`window.__game.audio.enabled`);
        await cdp.typeText('wasd p m 1 2 ');
        await cdp.pressKey('Escape', 'Escape', 27);
        const hotkeyState = await cdp.evaluate(`(() => {
          const input = document.getElementById('director-prompt-input');
          return {
            value: input.value,
            state: window.__game?.state,
            audio: window.__game.audio.enabled,
            audioBefore: ${JSON.stringify(audioBefore)},
            pauseHidden: document.getElementById('ov-pause').classList.contains('hidden'),
            helpHidden: document.getElementById('modal-help').classList.contains('hidden'),
            focused: document.activeElement === input,
            disabled: input.disabled,
          };
        })()`);
        assert.equal(hotkeyState.value, 'wasd p m 1 2 ');
        assert.equal(hotkeyState.state, 'director');
        assert.equal(hotkeyState.audio, audioBefore, 'M при печати не должен переключать звук');
        assert.equal(hotkeyState.pauseHidden, true);
        assert.equal(hotkeyState.helpHidden, true);
        assert.equal(hotkeyState.focused, true);
        assert.equal(hotkeyState.disabled, false);

        // Очищаем и вводим двухстрочный запрос.
        await cdp.pressShortcut('a');
        await cdp.pressBackspace();
        await cdp.insertText('Первая строка');
        await cdp.pressEnter({ shift: true });
        const afterShiftEnter = await cdp.evaluate(`(() => {
          const input = document.getElementById('director-prompt-input');
          return {
            value: input.value,
            state: window.__game?.state,
            focused: document.activeElement === input,
            requests: ${requestsBefore()},
          };
        })()`);
        assert.equal(afterShiftEnter.value, 'Первая строка\n');
        assert.equal(afterShiftEnter.state, 'director');
        assert.equal(afterShiftEnter.focused, true);
        assert.equal(afterShiftEnter.requests, beforeCount, 'Shift+Enter не должен отправлять сообщение');
        await cdp.insertText('вторая строка');
        const prompt = 'Первая строка\nвторая строка';
        assert.equal(await cdp.evaluate(`document.getElementById('director-prompt-input').value`), prompt);

        // Обычный Enter отправляет введённый текст.
        await cdp.pressEnter();
        const { snapshot, req } = await waitForAiResult(cdp, fakeAi, beforeCount + 1);
        const aiPrompt = req.messages[1]?.content || '';
        assert.ok(aiPrompt.includes(prompt), 'в AI-запрос должен попасть весь введённый текст с переносом строки');
        assert.equal(snapshot.activeTag, 'BODY');
        assert.equal(snapshot.inputDisabled, true);
        await cdp.pressKey('p', 'KeyP', 80);
        assert.ok(await cdp.waitFor("!document.getElementById('ov-pause').classList.contains('hidden')"));
        assert.deepEqual(cdp.pageErrors, []);
      });

      await t.test('режимы и повторное открытие не ломают поле; кнопка отправки и класс Mage работают', async () => {
        resetPageErrors();
        await openPage(cdp, app.baseUrl);
        const beforeCount = requestsBefore();

        // Mage -> выбор стихии -> Director: дополнительный экран не ломает поле.
        await startDirectorFromMenu(cdp, { classSelector: '[data-select-class="mage"]' });
        await cdp.typeText('Mage 2026! ');
        await cdp.insertText('Огненный шар и метеоры');
        await cdp.pressEnter();
        const first = await waitForAiResult(cdp, fakeAi, beforeCount + 1);
        assert.ok((first.req.messages[1]?.content || '').includes('Mage 2026! Огненный шар и метеоры'));

        // Закрываем карточку результата, пауза -> меню.
        await cdp.clickSelector('#btn-director-result-close');
        assert.ok(
          await cdp.waitFor(`document.getElementById('director-result').classList.contains('hidden')`, 2000)
        );
        await cdp.clickSelector('#btn-pause');
        assert.ok(await cdp.waitFor(`!document.getElementById('ov-pause').classList.contains('hidden')`, 3000));
        await cdp.clickSelector('#btn-menu-pause');
        assert.ok(
          await cdp.waitFor(
            `!document.getElementById('screen-menu').classList.contains('hidden') && window.__game?.state === 'menu'`,
            4000
          )
        );

        // Переключаем режимы Classic -> Endless -> Chaos (+Endless).
        await cdp.clickSelector('[data-select-mode="classic"]');
        await sleep(80);
        let menuState = await cdp.evaluate(`(() => ({
          mode: window.__game.mode,
          endless: window.__game.endless,
          wrapHidden: document.getElementById('chaos-endless-wrap').classList.contains('hidden'),
          toggle: document.getElementById('chaos-endless-toggle').checked,
        }))()`);
        assert.equal(menuState.mode, 'classic');
        assert.equal(menuState.endless, false);
        assert.equal(menuState.wrapHidden, true);

        await cdp.clickSelector('[data-select-mode="endless"]');
        await sleep(80);
        menuState = await cdp.evaluate(`(() => ({
          mode: window.__game.mode,
          endless: window.__game.endless,
          wrapHidden: document.getElementById('chaos-endless-wrap').classList.contains('hidden'),
        }))()`);
        assert.equal(menuState.mode, 'endless');
        assert.equal(menuState.endless, false);
        assert.equal(menuState.wrapHidden, true);

        await cdp.clickSelector('[data-select-mode="chaos"]');
        await sleep(80);
        menuState = await cdp.evaluate(`(() => ({
          mode: window.__game.mode,
          endless: window.__game.endless,
          wrapHidden: document.getElementById('chaos-endless-wrap').classList.contains('hidden'),
          toggle: document.getElementById('chaos-endless-toggle').checked,
        }))()`);
        assert.equal(menuState.mode, 'chaos');
        assert.equal(menuState.endless, false);
        assert.equal(menuState.wrapHidden, false);
        assert.equal(menuState.toggle, false);

        await cdp.clickSelector('#chaos-endless-toggle');
        await sleep(80);
        menuState = await cdp.evaluate(`(() => ({
          mode: window.__game.mode,
          endless: window.__game.endless,
          toggle: document.getElementById('chaos-endless-toggle').checked,
        }))()`);
        assert.equal(menuState.mode, 'chaos');
        assert.equal(menuState.endless, true);
        assert.equal(menuState.toggle, true);

        // Новый забег после возврата в меню: поле снова активно, пустое и в фокусе.
        const reopened = await startDirectorFromMenu(cdp, { classSelector: '[data-select-class="archer"]' });
        assert.equal(reopened.value, '');
        assert.equal(reopened.disabled, false);
        assert.equal(reopened.overlayHidden, false);
        const reopenUi = await cdp.evaluate(`(() => {
          const input = document.getElementById('director-prompt-input');
          const cs = getComputedStyle(input);
          return {
            userSelect: cs.userSelect,
            fontSize: cs.fontSize,
            focused: document.activeElement === input,
            count: document.getElementById('director-char-count').textContent,
          };
        })()`);
        assert.equal(reopenUi.userSelect, 'text');
        assert.ok(parseFloat(reopenUi.fontSize) >= 16);
        assert.equal(reopenUi.focused, true);
        assert.equal(reopenUi.count, '0 / 500');

        // Отправка кнопкой Send (реальный клик), а не только Enter.
        await cdp.clickSelector('#director-prompt-input');
        await cdp.typeText('Retry 2: ');
        await cdp.insertText('Повторная идея');
        const prompt2 = 'Retry 2: Повторная идея';
        await cdp.clickSelector('#btn-director-submit');
        const second = await waitForAiResult(cdp, fakeAi, beforeCount + 2);
        assert.ok((second.req.messages[1]?.content || '').includes(prompt2));
        assert.equal(second.snapshot.title, second.req.output.title);
        assert.deepEqual(cdp.pageErrors, []);
      });

      await t.test('мобильный ввод: touch-фокус, 16px, виртуальный ввод и отправка по Enter', async () => {
        resetPageErrors();
        await cdp.setViewport({ width: 390, height: 844, mobile: true, touch: true, deviceScaleFactor: 2 });
        await openPage(cdp, app.baseUrl);
        const beforeCount = requestsBefore();

        await startDirectorFromMenu(cdp, {
          classSelector: '[data-select-class="archer"]',
          mobileTap: true,
        });
        const mobileStyle = await cdp.evaluate(`(() => {
          const input = document.getElementById('director-prompt-input');
          const r = input.getBoundingClientRect();
          const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
          const cs = getComputedStyle(input);
          return {
            fontSize: cs.fontSize,
            userSelect: cs.userSelect,
            touchAction: cs.touchAction,
            disabled: input.disabled,
            hitId: hit?.id || '',
            w: r.width,
            h: r.height,
            left: r.left,
            right: r.right,
            viewportW: window.innerWidth,
          };
        })()`);
        assert.equal(mobileStyle.fontSize, '16px');
        assert.equal(mobileStyle.userSelect, 'text');
        assert.match(mobileStyle.touchAction, /manipulation/);
        assert.equal(mobileStyle.disabled, false);
        assert.equal(mobileStyle.hitId, 'director-prompt-input');
        assert.ok(mobileStyle.w > 150 && mobileStyle.h > 30);
        assert.ok(mobileStyle.left >= 0 && mobileStyle.right <= mobileStyle.viewportW + 1);

        // Тап по полю (touch-события CDP) фокусирует textarea.
        await cdp.evaluate('document.activeElement.blur()');
        await cdp.tapSelector('#director-prompt-input');
        assert.ok(
          await cdp.waitFor(`document.activeElement === document.getElementById('director-prompt-input')`, 2000),
          'тап по полю на мобильном не сфокусировал ввод'
        );
        // Ввод как с виртуальной клавиатуры/IME: кириллица, эмодзи и обычные символы.
        const mobilePrompt = 'Мобильная идея: fire 2026! 🔥';
        await cdp.insertText('Мобильная идея: ');
        await cdp.typeText('fire 2026! ');
        await cdp.insertText('🔥');
        assert.equal(await cdp.evaluate(`document.getElementById('director-prompt-input').value`), mobilePrompt);
        assert.equal(
          await cdp.evaluate(`document.activeElement === document.getElementById('director-prompt-input')`),
          true
        );
        await cdp.pressEnter();
        const mobile = await waitForAiResult(cdp, fakeAi, beforeCount + 1);
        assert.ok((mobile.req.messages[1]?.content || '').includes(mobilePrompt));
        await cdp.setViewport({ width: 1280, height: 900, mobile: false, touch: false, deviceScaleFactor: 1 });
        assert.deepEqual(cdp.pageErrors, []);
      });
    } finally {
      if (browser) {
        try {
          await browser.close();
        } catch {
          /* ignore */
        }
      }
      if (app) {
        try {
          app.proc.kill();
        } catch {
          /* ignore */
        }
      }
      await new Promise((resolve) => fakeAi.server.close(() => resolve()));
    }
  }
);
