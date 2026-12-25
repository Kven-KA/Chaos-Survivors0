// Общие помощники для Socket.IO-тестов (встроенный WebSocket Node.js,
// без socket.io-client). Не содержит тестов и не влияет на набор тестов.

import { createAppServer } from '../server.js';

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function waitUntil(fn, timeout = 2000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    if (await fn()) return true;
    await sleep(15);
  }
  return false;
}

export class RawClient {
  constructor(port) {
    this.ws = new WebSocket(`ws://127.0.0.1:${port}/socket.io/?EIO=4&transport=websocket`);
    this.nextId = 1;
    this.pending = new Map();
    this.events = [];
    this.waiters = [];
    this.id = null;
    this.ready = new Promise((resolve, reject) => {
      this._resolveReady = resolve;
      this._rejectReady = reject;
      this._readyTimer = setTimeout(() => reject(new Error('socket connect timeout')), 3000);
    });
    this.ws.addEventListener('message', (ev) => this._onMessage(ev.data));
    this.ws.addEventListener('error', () => {
      try {
        this._rejectReady(new Error('ws error'));
      } catch {
        /* ignore */
      }
    });
    this.ws.addEventListener('close', () => {
      for (const p of this.pending.values()) {
        clearTimeout(p.timer);
        p.reject(new Error('socket closed'));
      }
      this.pending.clear();
    });
  }

  _onMessage(data) {
    const raw = typeof data === 'string' ? data : String(data);
    for (const packet of raw.split('\x1e')) this._handlePacket(packet);
  }

  _handlePacket(s) {
    if (!s) return;
    if (s.startsWith('0')) {
      this.ws.send('40');
      return;
    }
    if (s === '2') {
      this.ws.send('3');
      return;
    }
    if (s.startsWith('40')) {
      const m = /^40(\{.*\})?$/s.exec(s);
      if (m && m[1]) {
        try {
          const info = JSON.parse(m[1]);
          this.id = info.sid || null;
        } catch {
          /* ignore */
        }
      }
      clearTimeout(this._readyTimer);
      this._resolveReady();
      return;
    }
    if (!s.startsWith('42') && !s.startsWith('43')) return;
    const ack = s.startsWith('43');
    const m = /^(\d*)(.*)$/s.exec(s.slice(2));
    if (!m) return;
    let arr;
    try {
      arr = JSON.parse(m[2]);
    } catch {
      return;
    }
    if (ack) {
      const id = Number(m[1]);
      const p = this.pending.get(id);
      if (p) {
        this.pending.delete(id);
        clearTimeout(p.timer);
        p.resolve(arr[0]);
      }
      return;
    }
    const [event, payload] = arr;
    const idx = this.waiters.findIndex((w) => w.event === event && w.predicate(payload));
    if (idx >= 0) {
      const [w] = this.waiters.splice(idx, 1);
      clearTimeout(w.timer);
      w.resolve(payload);
    } else {
      this.events.push({ event, payload });
    }
  }

  async connect() {
    await this.ready;
    return this;
  }

  emit(event, payload) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`ack timeout: ${event}`));
      }, 3000);
      this.pending.set(id, { resolve, reject, timer });
      this.ws.send(`42${id}${JSON.stringify([event, payload])}`);
    });
  }

  waitFor(event, predicate = () => true, timeout = 3000) {
    const idx = this.events.findIndex((e) => e.event === event && predicate(e.payload));
    if (idx >= 0) {
      const [e] = this.events.splice(idx, 1);
      return Promise.resolve(e.payload);
    }
    return new Promise((resolve, reject) => {
      const w = { event, predicate, resolve, reject, timer: null };
      w.timer = setTimeout(() => {
        const i = this.waiters.indexOf(w);
        if (i >= 0) this.waiters.splice(i, 1);
        reject(new Error(`event timeout: ${event}`));
      }, timeout);
      this.waiters.push(w);
    });
  }

  async close() {
    for (const w of this.waiters) clearTimeout(w.timer);
    this.waiters = [];
    for (const p of this.pending.values()) {
      clearTimeout(p.timer);
      p.reject(new Error('socket closed'));
    }
    this.pending.clear();
    if (this.ws.readyState === WebSocket.CLOSED) return;
    await new Promise((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        resolve();
      };
      this.ws.addEventListener('close', finish, { once: true });
      try {
        this.ws.close();
      } catch {
        finish();
      }
      setTimeout(finish, 300);
    });
  }
}

export async function withServer(opts, fn) {
  const srv = createAppServer(opts);
  const addr = await srv.start(0, '127.0.0.1');
  const port = addr.port;
  const base = `http://127.0.0.1:${port}`;
  const clients = [];
  const openClient = async () => {
    const c = await new RawClient(port).connect();
    clients.push(c);
    return c;
  };
  try {
    return await fn({ srv, port, base, openClient });
  } finally {
    for (const c of clients) await c.close();
    await srv.close();
  }
}
