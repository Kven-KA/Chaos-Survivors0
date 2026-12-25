# Chaos Survivors 2.1

- До изменений проверь git status, оба diff и вложенные AGENTS.md. Сохраняй чужую работу. Смотри README.md, PROGRESS_2_1.md и PROGRESS_AI_CHAOS.md. При расхождениях сверяйся с кодом и тестами.
- Установка через npm.cmd ci, запуск через npm.cmd start (localhost:3000), разработка через npm.cmd run dev. Для полного тестирования используй Node 22.4+ со встроенным WebSocket и Chrome/Edge/Chromium (можно задать BROWSER_PATH).
- Выполни npm.cmd test и npm.cmd run check при работающем сервере. Проверяй число пропусков. Отдельный прогон через node --test tests/directorBrowser.test.js использует локальный HTTP mock и настоящий браузер с временным профилем. Тест Ctrl+C меняет буфер обмена.

## Карта проекта

- server.js обслуживает public/, /api/health, /api/chaos/*, /api/director/status и Socket.IO. server/rooms.js хранит комнаты на 1–4 игроков. Клиент сети в public/js/net/socketClient.js.
- public/index.html и css/style.css задают экраны. public/js/main.js запускает Canvas, game/game.js управляет состояниями, core/input.js обрабатывает управление, ui/ui.js отвечает за формы и HUD.
- В public/js/entities находятся классы, игрок, враги и боссы. game/waves.js задаёт 15 волн с боссами на 5/10/15, combat.js и upgrades.js отвечают за бой и улучшения. Сохраняй шесть классов, кооператив, Classic, Endless и Chaos. Mage использует управляемую сферу, ману и специализации огня, электричества и земли. Не возвращай fireBolts для Mage.
- Обычные события Chaos работают через game/chaos.js и server/chaosAi.js (CHAOS_AI_PROVIDER и CHAOS_AI_*). Только Chaos + Endless открывает Director. server/director.js собирает одну идею на игрока, server/directorAi.js вызывает провайдера, public/js/game/director.js проверяет эффекты. Сохраняй таймер и локальный fallback.
- При connecting поле заблокировано, при collecting доступно до отправки. Не сбрасывай черновик при обновлении участников. Enter отправляет, Shift+Enter добавляет строку. Не перехватывай ввод и IME игровыми клавишами.

## Публикация

- После проверок изучи staged diff, исключи секреты и временные файлы. Публикуй по поручению владельца в origin/main без force, сверяй HEAD с удалённой веткой.
- Render запускает npm start с PORT. Комнаты и забеги живут в памяти одного процесса. Секреты только в серверном окружении. Для Groq нужны AI_PROVIDER=groq, AI_BASE_URL=https://api.groq.com/openai/v1, AI_MODEL и AI_API_KEY. Локально используй mock.
- Подтверждай деплой по версии коммита в Render и проверяй опубликованные /api/health, /api/director/status и форму. Успешный push сам по себе деплой не подтверждает.
