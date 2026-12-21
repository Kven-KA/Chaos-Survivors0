// Общие заглушки для Node-тестов (без DOM и браузера).

export function makeFx() {
  const calls = { rings: [], bursts: [], texts: [], telegraphs: [], flashes: [], shakes: [], slashes: [], particles: [] };
  return {
    calls,
    slash: (o) => calls.slashes.push(o),
    addParticle: (p) => {
      calls.particles.push(p);
      return p;
    },
    ring: (x, y, o) => calls.rings.push({ x, y, ...o }),
    burst: (x, y, o) => calls.bursts.push({ x, y, ...o }),
    text: (x, y, text, o) => calls.texts.push({ x, y, text, ...o }),
    telegraph: (o) => {
      calls.telegraphs.push(o);
      return o;
    },
    flash: (rgb, a, b) => calls.flashes.push({ rgb, a, b }),
    shake: (n) => calls.shakes.push(n),
  };
}

export function makeAudio() {
  const played = [];
  return {
    played,
    enabled: true,
    play(name) {
      played.push(name);
    },
    unlock() {},
    toggle() {
      return true;
    },
  };
}

// Минимальный «мир» для тестов Player/Boss/CombatSystem.
export function makeGame(overrides = {}) {
  const fx = makeFx();
  const audio = makeAudio();
  const game = {
    time: 0,
    state: 'playing',
    player: null,
    enemies: [],
    kills: 0,
    damageDealt: 0,
    damageTaken: 0,
    effects: fx,
    audio,
    waves: { killedInWave: 0 },
    levelUps: [],
    appliedUpgrades: [],
    damageEvents: [],
    deathCalls: 0,
    onLevelUp(level) {
      this.levelUps.push(level);
    },
    onUpgradeApplied(upgrade) {
      this.appliedUpgrades.push(upgrade.id);
    },
    onPlayerDamaged(dmg) {
      this.damageTaken += dmg;
      this.damageEvents.push(dmg);
    },
    onPlayerDeath() {
      this.deathCalls++;
    },
    ...overrides,
  };
  return game;
}
