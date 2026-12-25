// Минимальный CDP-клиент для реальных браузерных тестов без внешних зависимостей.
// Использует установленный Chrome/Chromium/Edge и встроенный WebSocket Node.js.

import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export function findBrowserExecutable() {
  const env = process.env;
  const candidates = [
    env.BROWSER_PATH,
    env.CHROME_PATH,
    env.EDGE_PATH,
    env['PROGRAMFILES'] &&
      path.join(env['PROGRAMFILES'], 'Google', 'Chrome', 'Application', 'chrome.exe'),
    env['PROGRAMFILES(X86)'] &&
      path.join(env['PROGRAMFILES(X86)'], 'Google', 'Chrome', 'Application', 'chrome.exe'),
    env['LOCALAPPDATA'] &&
      path.join(env['LOCALAPPDATA'], 'Google', 'Chrome', 'Application', 'chrome.exe'),
    env['PROGRAMFILES(X86)'] &&
      path.join(env['PROGRAMFILES(X86)'], 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    env['PROGRAMFILES'] &&
      path.join(env['PROGRAMFILES'], 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
  ].filter(Boolean);
  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate;
  }
  return null;
}

export function getFreePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

// Раскладка символов для Input.dispatchKeyEvent (реальные keydown/keyup,
// а не только вставка текста). Не-ASCII символы отправляются через insertText
// как ввод с IME/виртуальной клавиатуры.
const CHAR_KEYS = new Map([
  [' ', { key: ' ', code: 'Space', vk: 32 }],
  [',', { key: ',', code: 'Comma', vk: 188 }],
  ['.', { key: '.', code: 'Period', vk: 190 }],
  ['!', { key: '!', code: 'Digit1', vk: 49, shift: true }],
  ['?', { key: '?', code: 'Slash', vk: 191, shift: true }],
  [':', { key: ':', code: 'Semicolon', vk: 186, shift: true }],
  [';', { key: ';', code: 'Semicolon', vk: 186 }],
  ['"', { key: '"', code: 'Quote', vk: 222, shift: true }],
  ["'", { key: "'", code: 'Quote', vk: 222 }],
  ['-', { key: '-', code: 'Minus', vk: 189 }],
  ['_', { key: '_', code: 'Minus', vk: 189, shift: true }],
  ['=', { key: '=', code: 'Equal', vk: 187 }],
  ['+', { key: '+', code: 'Equal', vk: 187, shift: true }],
  ['(', { key: '(', code: 'Digit9', vk: 57, shift: true }],
  [')', { key: ')', code: 'Digit0', vk: 48, shift: true }],
  ['%', { key: '%', code: 'Digit5', vk: 53, shift: true }],
  ['@', { key: '@', code: 'Digit2', vk: 50, shift: true }],
  ['#', { key: '#', code: 'Digit3', vk: 51, shift: true }],
  ['$', { key: '$', code: 'Digit4', vk: 52, shift: true }],
  ['/', { key: '/', code: 'Slash', vk: 191 }],
  ['\\', { key: '\\', code: 'Backslash', vk: 220 }],
  ['[', { key: '[', code: 'BracketLeft', vk: 219 }],
  [']', { key: ']', code: 'BracketRight', vk: 221 }],
]);

function charKeyDef(ch) {
  if (CHAR_KEYS.has(ch)) return CHAR_KEYS.get(ch);
  if (/^[a-z]$/.test(ch)) {
    return { key: ch, code: `Key${ch.toUpperCase()}`, vk: ch.toUpperCase().charCodeAt(0) };
  }
  if (/^[A-Z]$/.test(ch)) {
    return {
      key: ch,
      code: `Key${ch}`,
      vk: ch.charCodeAt(0),
      shift: true,
    };
  }
  if (/^[0-9]$/.test(ch)) {
    return { key: ch, code: `Digit${ch}`, vk: ch.charCodeAt(0) };
  }
  return null;
}

export async function launchBrowser({ executable, width = 1280, height = 900 } = {}) {
  if (!executable) throw new Error('browser executable is required');
  const debugPort = await getFreePort();
  const profileDir = mkdtempSync(path.join(os.tmpdir(), 'cs-cdp-'));
  const args = [
    `--remote-debugging-port=${debugPort}`,
    `--user-data-dir=${profileDir}`,
    '--headless=new',
    '--disable-gpu',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-extensions',
    '--disable-background-networking',
    '--disable-sync',
    '--mute-audio',
    `--window-size=${width},${height}`,
    'about:blank',
  ];
  const proc = spawn(executable, args, { stdio: 'ignore', windowsHide: true });
  let exited = false;
  let exitCode = null;
  proc.once('exit', (code) => {
    exited = true;
    exitCode = code;
  });

  let target = null;
  for (let i = 0; i < 120; i++) {
    if (exited) break;
    try {
      const list = await (await fetch(`http://127.0.0.1:${debugPort}/json/list`)).json();
      target = list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
      if (target) break;
    } catch {
      /* браузер ещё запускается */
    }
    await sleep(100);
  }
  if (!target) {
    try {
      proc.kill();
    } catch {
      /* ignore */
    }
    try {
      rmSync(profileDir, { recursive: true, force: true });
    } catch {
      /* ignore */
    }
    throw new Error(`CDP target not found (browser exit code: ${exitCode})`);
  }

  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('CDP websocket open timeout')), 8000);
    ws.addEventListener(
      'open',
      () => {
        clearTimeout(timer);
        resolve();
      },
      { once: true }
    );
    ws.addEventListener(
      'error',
      () => {
        clearTimeout(timer);
        reject(new Error('CDP websocket error'));
      },
      { once: true }
    );
  });

  let nextId = 0;
  const pending = new Map();
  const pageErrors = [];
  ws.addEventListener('message', (event) => {
    let msg;
    try {
      msg = JSON.parse(event.data);
    } catch {
      return;
    }
    if (msg.id && pending.has(msg.id)) {
      const p = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) p.reject(new Error(`${p.method}: ${JSON.stringify(msg.error)}`));
      else p.resolve(msg.result);
      return;
    }
    if (msg.method === 'Runtime.exceptionThrown') {
      const d = msg.params?.exceptionDetails;
      pageErrors.push(d?.exception?.description || d?.text || 'page exception');
    }
  });
  ws.addEventListener('close', () => {
    for (const p of pending.values()) p.reject(new Error(`${p.method}: CDP closed`));
    pending.clear();
  });

  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      if (ws.readyState !== WebSocket.OPEN) {
        reject(new Error(`${method}: CDP not connected`));
        return;
      }
      const id = ++nextId;
      pending.set(id, { resolve, reject, method });
      ws.send(JSON.stringify({ id, method, params }));
    });

  await send('Page.enable');
  await send('Runtime.enable');

  const evaluate = async (expression) => {
    const res = await send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
      userGesture: true,
    });
    if (res.exceptionDetails) {
      const desc = res.exceptionDetails.exception?.description || res.exceptionDetails.text;
      throw new Error(`evaluate failed: ${desc}`);
    }
    return res.result?.value;
  };

  const waitFor = async (expression, timeout = 6000, interval = 50) => {
    const started = Date.now();
    while (Date.now() - started < timeout) {
      try {
        if (await evaluate(expression)) return true;
      } catch {
        /* навигация/перерисовка */
      }
      await sleep(interval);
    }
    return false;
  };

  const setViewport = async ({
    width: w = width,
    height: h = height,
    mobile = false,
    touch = false,
    deviceScaleFactor = 1,
  } = {}) => {
    await send('Emulation.setDeviceMetricsOverride', {
      width: w,
      height: h,
      deviceScaleFactor,
      mobile,
    });
    await send('Emulation.setTouchEmulationEnabled', {
      enabled: !!touch,
      ...(touch ? { maxTouchPoints: 1 } : {}),
    });
  };

  const navigate = async (url) => {
    url = new URL(url).href;
    await send('Page.navigate', { url });
    const ok = await waitFor(
      `document.readyState === 'complete' && location.href === ${JSON.stringify(url)}`,
      8000
    );
    if (!ok) throw new Error(`navigation timeout: ${url}`);
  };

  const selectorRect = async (selector) => {
    const rect = await evaluate(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el) return null;
      el.scrollIntoView({ block: 'center', inline: 'center' });
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height };
    })()`);
    if (!rect) throw new Error(`selector not found: ${selector}`);
    if (rect.w <= 0 || rect.h <= 0) throw new Error(`selector has zero size: ${selector}`);
    return rect;
  };

  const clickPoint = async (x, y) => {
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
    await send('Input.dispatchMouseEvent', {
      type: 'mousePressed',
      x,
      y,
      button: 'left',
      buttons: 1,
      clickCount: 1,
    });
    await send('Input.dispatchMouseEvent', {
      type: 'mouseReleased',
      x,
      y,
      button: 'left',
      buttons: 0,
      clickCount: 1,
    });
    await sleep(40);
  };

  const clickSelector = async (selector) => {
    const rect = await selectorRect(selector);
    const x = rect.x;
    const y = rect.y;
    const inside = await evaluate(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      const hit = document.elementFromPoint(${x}, ${y});
      return !!hit && (hit === el || el.contains(hit) || hit.contains(el));
    })()`);
    if (!inside) throw new Error(`selector is covered at click point: ${selector}`);
    await clickPoint(x, y);
    return rect;
  };

  const tapSelector = async (selector) => {
    const rect = await selectorRect(selector);
    const point = { x: Math.round(rect.x), y: Math.round(rect.y) };
    await send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ ...point, id: 1, radiusX: 4, radiusY: 4, force: 1 }],
    });
    await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await sleep(60);
    return rect;
  };

  const pressKey = async (key, code, vk, opts = {}) => {
    const modifiers = opts.modifiers || 0;
    const base = {
      key,
      code,
      windowsVirtualKeyCode: vk,
      nativeVirtualKeyCode: vk,
      modifiers,
    };
    const down = {
      ...base,
      type: opts.text !== undefined ? 'keyDown' : 'rawKeyDown',
    };
    if (opts.text !== undefined) {
      down.text = opts.text;
      down.unmodifiedText = opts.unmodifiedText ?? opts.text;
    }
    if (opts.commands) down.commands = opts.commands;
    await send('Input.dispatchKeyEvent', down);
    await send('Input.dispatchKeyEvent', { ...base, type: 'keyUp' });
    await sleep(15);
  };

  const pressEnter = async ({ shift = false } = {}) => {
    const modifiers = shift ? 8 : 0;
    const base = {
      key: 'Enter',
      code: 'Enter',
      windowsVirtualKeyCode: 13,
      nativeVirtualKeyCode: 13,
      modifiers,
    };
    await send('Input.dispatchKeyEvent', { ...base, type: 'rawKeyDown' });
    if (shift) {
      await send('Input.dispatchKeyEvent', {
        ...base,
        type: 'char',
        text: '\r',
        unmodifiedText: '\r',
      });
    }
    await send('Input.dispatchKeyEvent', { ...base, type: 'keyUp' });
    await sleep(40);
  };

  const pressShortcut = async (letter, modifiers = 2) => {
    const lower = String(letter).toLowerCase();
    const upper = lower.toUpperCase();
    // В headless Chrome rawKeyDown для Ctrl+C/V не доходит до редактора.
    await pressKey(lower, `Key${upper}`, upper.charCodeAt(0), {
      modifiers,
      text: lower,
    });
  };

  const pressBackspace = async () => {
    await pressKey('Backspace', 'Backspace', 8);
  };

  const insertText = async (text) => {
    await send('Input.insertText', { text });
    await sleep(30);
  };

  const typeText = async (text) => {
    let pendingText = '';
    for (const ch of text) {
      const def = charKeyDef(ch);
      if (def) {
        if (pendingText) {
          await insertText(pendingText);
          pendingText = '';
        }
        await pressKey(def.key, def.code, def.vk, {
          text: ch,
          modifiers: def.shift ? 8 : 0,
        });
      } else {
        pendingText += ch;
      }
    }
    if (pendingText) await insertText(pendingText);
  };

  const close = async () => {
    try {
      if (ws.readyState === WebSocket.OPEN) await send('Browser.close');
    } catch {
      /* браузер мог закрыться сам */
    }
    try {
      ws.close();
    } catch {
      /* ignore */
    }
    const started = Date.now();
    while (!exited && Date.now() - started < 1500) await sleep(30);
    if (!exited) {
      try {
        proc.kill();
      } catch {
        /* ignore */
      }
      const killStart = Date.now();
      while (!exited && Date.now() - killStart < 1000) await sleep(30);
    }
    for (let i = 0; i < 5; i++) {
      try {
        rmSync(profileDir, { recursive: true, force: true });
        break;
      } catch {
        await sleep(80);
      }
    }
  };

  try {
    await send('Emulation.setFocusEmulationEnabled', { enabled: true });
    await setViewport();
  } catch (error) {
    await close();
    throw error;
  }
  return {
    send,
    evaluate,
    waitFor,
    setViewport,
    navigate,
    clickPoint,
    clickSelector,
    tapSelector,
    pressKey,
    pressEnter,
    pressShortcut,
    pressBackspace,
    insertText,
    typeText,
    pageErrors,
    close,
  };
}
