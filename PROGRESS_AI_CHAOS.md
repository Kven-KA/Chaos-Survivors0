# AI Chaos Director — прогресс реализации

Дата старта: 2026-12-25

Цель: AI Chaos Director для связки **Chaos Mode + Endless Mode** (в обычных
режимах и комнатах не активен), серверная обработка идей игроков через
allowlist эффектов, MIX, fallback и тесты.

## План этапов

1. Архитектура и общий модуль реестра эффектов/валидации/MIX
   (`public/js/game/director.js`).
2. Серверный AI-адаптер (`server/directorAi.js`): env-конфигурация, mock,
   Gemini/OpenAI-совместимый провайдер, таймаут, квоты, fallback.
3. Серверный менеджер забегов (`server/director.js`) + интеграция в
   `server.js` и `server/rooms.js` (флаг `endless` у Chaos-комнаты, Socket.IO
   `director:*`, защита правил подачи).
4. Клиент: выбор Chaos + Endless, экран ввода идеи, синхронизация результата,
   применение allowlist-модификаторов в `ChaosManager`/`Game`, HUD и справка.
5. Автотесты (`tests/director*.test.js`), проверки `npm.cmd test` и
   `npm.cmd run check`, README/Render-инструкции, коммит и push.

## Журнал

- Этап 0: изучение архитектуры, baseline 173/173 тестов. Изменений кода нет.
- Этап 1: общий модуль `public/js/game/director.js` — реестр 17 эффектов
  (allowlist), санитизация промптов (500 символов, анти-инъекции),
  строгая валидация вывода ИИ (схема, типы, границы, `NaN`/`Infinity`,
  prototype-ключи), MIX совместимых/конфликтующих эффектов, детерминированный
  fallback и описание каталога для промпта. Покрыт тестами в
  `tests/director.test.js`.
- Этап 2: серверный адаптер `server/directorAi.js` — провайдер-независимая
  конфигурация из env, disabled/mock/`local`, Gemini и OpenAI-совместимый
  провайдер (OpenAI, Groq, OpenRouter через `AI_BASE_URL`), один запрос без
  повторов, ограничения вывода (900 токенов / 12000 символов), таймаут с
  очисткой таймера, классификация ошибок (`missing_key`, `quota_exhausted`,
  `timeout`, `provider_auth`, `provider_error`, `invalid_json`,
  `invalid_output`, `output_too_large`, `ai_disabled`), `info()` без секретов.
- Этап 3: `server/director.js` + `server.js` + `server/rooms.js` — забеги
  Director с уникальным `runId`, участниками из socket/room, одной
  неизменяемой идеей на игрока, немедленной обработкой после последней идеи
  или ограниченным таймером, single-flight обработкой и кэшем результата,
  сохранением идеи после выхода/дисконнекта и отклонением вышедших до подачи;
  `director:start|submit|state`, `director:update|result`, rate limit,
  `room:endless`, `game:start.director`, `/api/director/status`, отдельные
  поля `directorAi` в `/api/health`; режим только для Chaos+Endless.
- Этап 4: клиент — Chaos+Endless в меню и лобби, экран ввода идеи с
  ограничением 500 символов, панель результата с пометкой AI/mock/fallback и
  MIX, синхронизация результата комнаты, локальный fallback при обрыве связи
  и сетевых ошибках, применение результата как первого события Chaos один раз
  через `ChaosManager.setDirectorResult`, HUD/справка/стили.
- Этап 5: автотесты `tests/director.test.js` (19 тестов) и
  `tests/directorServer.test.js` (6 Socket.IO/REST-тестов) — solo, комната
  на 4 игроков, дубликаты, подмена `playerId`, посторонние, дисконнект/выход
  после и до подачи, таймер без части идей, пустой таймер, повторная
  обработка, MIX совместимых и конфликтующих эффектов, невалидный JSON,
  неизвестный эффект, `NaN`/`Infinity`, missing key, quota, timeout,
  disabled, fallback, одинаковая рассылка результата, выключение в
  Classic/обычном Endless/Chaos без Endless, сброс на новом забеге,
  отсутствие секретов в health/status, rate limit. Провайдеры в тестах —
  только fake/mock, платные API не вызываются.
- Проверки: `npm.cmd test` — 198/198 pass; `npm.cmd run check` — 47 JS-файлов,
  32 обязательных файла, ошибок нет. README дополнен разделами про Director,
  env-переменные Render, бесплатные лимиты провайдеров (Gemini/Groq/OpenRouter,
  проверено 2026-12-25), in-memory ограничение Render и минимальный план
  персистентности, локальную разработку и ручную проверку.
