// Проверка проекта: синтаксис всех JS-файлов, наличие обязательных файлов,
// отсутствие внешних ассетов и (если сервер запущен) доступность /api/health.
// Запуск: npm run check

import { spawnSync } from 'node:child_process';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const REQUIRED_FILES = [
  'package.json',
  'server.js',
  'README.md',
  'public/index.html',
  'public/css/style.css',
  'public/js/main.js',
  'public/js/core/utils.js',
  'public/js/core/input.js',
  'public/js/core/audio.js',
  'public/js/entities/classes.js',
  'public/js/entities/player.js',
  'public/js/entities/enemyBase.js',
  'public/js/entities/enemy.js',
  'public/js/entities/boss.js',
  'public/js/game/config.js',
  'public/js/game/combat.js',
  'public/js/game/waves.js',
  'public/js/game/upgrades.js',
  'public/js/game/chaos.js',
  'public/js/game/director.js',
  'public/js/game/records.js',
  'public/js/net/socketClient.js',
  'server/rooms.js',
  'server/chaosAi.js',
  'server/director.js',
  'server/directorAi.js',
  'public/js/game/game.js',
  'public/js/render/arena.js',
  'public/js/render/effects.js',
  'public/js/render/sprites.js',
  'public/js/render/renderer.js',
  'public/js/ui/ui.js',
];

// Временные отладочные файлы не должны попадать в поставку.
const FORBIDDEN_FILES = ['public/__devbot.js'];

const results = [];
let failed = 0;

function ok(name, detail = '') {
  results.push({ name, ok: true, detail });
  console.log(`  [OK]   ${name}${detail ? ` — ${detail}` : ''}`);
}

function fail(name, detail = '') {
  failed++;
  results.push({ name, ok: false, detail });
  console.log(`  [FAIL] ${name}${detail ? ` — ${detail}` : ''}`);
}

function walkJs(dir, out = []) {
  for (const entry of readdirSync(dir)) {
    if (entry === 'node_modules' || entry === '.git') continue;
    const full = path.join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) walkJs(full, out);
    else if (entry.endsWith('.js')) out.push(full);
  }
  return out;
}

console.log('\nChaos Survivors — проверка проекта\n');

// 1. Обязательные файлы
console.log('1) Обязательные файлы');
for (const rel of REQUIRED_FILES) {
  if (existsSync(path.join(ROOT, rel))) ok(rel);
  else fail(rel, 'файл отсутствует');
}
for (const rel of FORBIDDEN_FILES) {
  if (existsSync(path.join(ROOT, rel))) fail(rel, 'временный файл найден, его нужно удалить');
}
if (FORBIDDEN_FILES.every((rel) => !existsSync(path.join(ROOT, rel)))) {
  ok('Временные файлы', 'не найдены');
}

// 2. Синтаксис JS (node --check)
console.log('\n2) Синтаксис JavaScript (node --check)');
const jsFiles = [
  path.join(ROOT, 'server.js'),
  ...walkJs(path.join(ROOT, 'server')),
  ...walkJs(path.join(ROOT, 'public')),
  ...walkJs(path.join(ROOT, 'scripts')),
  ...walkJs(path.join(ROOT, 'tests')),
].sort();
let syntaxOk = 0;
for (const file of jsFiles) {
  const res = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
  const rel = path.relative(ROOT, file);
  if (res.status === 0) {
    syntaxOk++;
  } else {
    fail(`Синтаксис: ${rel}`, (res.stderr || res.stdout || '').trim().split('\n')[0]);
  }
}
if (syntaxOk === jsFiles.length) ok(`Синтаксис ${jsFiles.length} JS-файлов`);

// 3. HTML/CSS: только локальные ресурсы, без внешних картинок и CDN
console.log('\n3) HTML и CSS без внешних ассетов');
const html = readFileSync(path.join(ROOT, 'public/index.html'), 'utf8');
const css = readFileSync(path.join(ROOT, 'public/css/style.css'), 'utf8');
const externalHtml = /(?:src|href)\s*=\s*["']https?:\/\//i.test(html);
const externalCss = /url\(\s*["']?https?:\/\//i.test(css) || /@import\s+(?:url\()?["']?https?:\/\//i.test(css);
if (externalHtml) fail('index.html', 'найдены внешние ссылки http(s)');
else ok('index.html', 'внешних ссылок нет');
if (externalCss) fail('style.css', 'найдены внешние url(...)');
else ok('style.css', 'внешних url(...) нет');
if (html.includes('src="/js/main.js"') && html.includes('href="/css/style.css"')) {
  ok('Подключение клиента', '/js/main.js и /css/style.css');
} else {
  fail('Подключение клиента', 'не найдены ссылки на main.js/style.css');
}
if (!/<img\b/i.test(html) && !/<img\b/i.test(css)) ok('Теги <img>', 'отсутствуют (визуал только Canvas/CSS)');
else fail('Теги <img>', 'найдены изображения');

// 4. Health-check запущенного сервера (необязательно для прохождения проверки)
console.log('\n4) Сервер (если запущен)');
const port = Number(process.env.PORT) || 3000;
let online = false;
try {
  const res = await fetch(`http://localhost:${port}/api/health`, { signal: AbortSignal.timeout(1200) });
  const data = await res.json();
  if (res.ok && data.ok) {
    online = true;
    ok('GET /api/health', `${data.game} v${data.version}`);
  } else {
    fail('GET /api/health', `неожиданный ответ ${res.status}`);
  }
} catch {
  console.log(`  [INFO] Сервер на localhost:${port} не запущен — проверка HTTP пропущена (запустите «npm start»).`);
}

console.log('\nИтог:');
if (failed === 0) {
  console.log(`  Проверка пройдена: ${jsFiles.length} JS-файлов, ${REQUIRED_FILES.length} обязательных файлов, сервер: ${online ? 'онлайн' : 'не проверялся'}.`);
  process.exit(0);
} else {
  console.log(`  Ошибок: ${failed}.`);
  process.exit(1);
}
