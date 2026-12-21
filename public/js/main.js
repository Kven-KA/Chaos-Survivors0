// Точка входа клиента: создаёт игру и запускает цикл рендера.
// Мультиплеер (Socket.IO) и серверный ИИ пока не подключены — см. README.md.

import { Game } from './game/game.js';

function boot() {
  const canvas = document.getElementById('game-canvas');
  if (!canvas) {
    console.error('Chaos Survivors: не найден элемент #game-canvas');
    return;
  }

  const game = new Game(canvas);
  game.start();

  // Доступ для отладки из консоли браузера и автотестов.
  window.__game = game;
  window.__CHAOS_READY__ = true;
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot, { once: true });
} else {
  boot();
}
