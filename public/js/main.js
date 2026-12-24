// Точка входа клиента: создаёт игру и запускает цикл рендера.
// Сетевой слой (Socket.IO) и Chaos Prompt AI подключаются через UI/Game.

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
