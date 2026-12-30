'use strict';
// Minimal client for Discord's local Rich Presence socket. No dependencies.
const fs = require('fs');
const net = require('net');
const path = require('path');
const crypto = require('crypto');

const OP = { HANDSHAKE: 0, FRAME: 1, CLOSE: 2, PING: 3, PONG: 4 };
const TIMEOUT = 5000;

function socketPaths() {
  const out = [];
  if (process.platform === 'win32') {
    for (let i = 0; i < 10; i++) out.push(`\\\\?\\pipe\\discord-ipc-${i}`);
    return out;
  }
  const { XDG_RUNTIME_DIR, TMPDIR, TMP, TEMP } = process.env;
  const bases = [...new Set([XDG_RUNTIME_DIR, TMPDIR, TMP, TEMP, '/tmp'].filter(Boolean))];
  const subs = ['', 'app/com.discordapp.Discord', 'snap.discord'];
  for (const b of bases) for (const s of subs) for (let i = 0; i < 10; i++) out.push(path.join(b, s, `discord-ipc-${i}`));
  return out;
}

function encode(op, data) {
  const body = Buffer.from(JSON.stringify(data));
  const head = Buffer.alloc(8);
  head.writeInt32LE(op, 0);
  head.writeInt32LE(body.length, 4);
  return Buffer.concat([head, body]);
}

// Shared folders such as /tmp let another user leave a fake socket there.
function trusted(p) {
  if (process.platform === 'win32') return true;
  try { const s = fs.statSync(p); return s.isSocket() && s.uid === process.getuid(); } catch { return false; }
}
// Text from the other end is shown in the doctor, so keep it short and plain.
const clean = (s) => String(s || '').replace(/[^\x20-\x7e]/g, '').slice(0, 120);

const open = (p) => new Promise((resolve, reject) => {
  const s = net.createConnection(p);
  s.once('connect', () => { s.removeListener('error', reject); resolve(s); });
  s.once('error', reject);
});

class DiscordIPC {
  constructor(clientId) {
    this.clientId = clientId;
    this.pending = new Map();
    this.buffer = Buffer.alloc(0);
    this.closed = false;
    this.error = '';
  }

  async connect() {
    if (!/^\d{17,20}$/.test(this.clientId)) throw new Error('Application ID should be 17 to 20 digits');
    let found = false;
    for (const p of socketPaths()) {
      if (!trusted(p)) continue;
      try { this.socket = await open(p); found = true; break; } catch {}
    }
    if (!found) throw new Error('Discord desktop app not found. Is it running?');
    this.socket.on('data', (d) => this.onData(d));
    this.socket.on('error', (e) => this.fail(e.message));
    this.socket.on('close', () => this.fail('Discord closed the connection'));
    const ready = this.wait('ready');
    this.socket.write(encode(OP.HANDSHAKE, { v: 1, client_id: this.clientId }));
    await ready;
  }

  wait(key) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { this.pending.delete(key); reject(new Error('Discord did not reply')); }, TIMEOUT);
      this.pending.set(key, { resolve, reject, timer });
    });
  }

  settle(key, error, value) {
    const p = this.pending.get(key);
    if (!p) return;
    this.pending.delete(key);
    clearTimeout(p.timer);
    if (error) p.reject(new Error(error)); else p.resolve(value);
  }

  onData(chunk) {
    this.buffer = Buffer.concat([this.buffer, chunk]);
    while (this.buffer.length >= 8) {
      const op = this.buffer.readInt32LE(0);
      const len = this.buffer.readInt32LE(4);
      if (len < 0 || len > 1 << 20) return this.fail('Bad data from Discord');
      if (this.buffer.length < 8 + len) return;
      let msg = {};
      try { msg = JSON.parse(this.buffer.subarray(8, 8 + len).toString()); } catch {}
      this.buffer = this.buffer.subarray(8 + len);
      if (op === OP.PING) this.socket.write(encode(OP.PONG, msg));
      else if (op === OP.CLOSE) return this.fail(clean(msg.message) || 'Discord refused the connection');
      else if (msg.evt === 'READY') this.settle('ready');
      else if (msg.nonce) this.settle(msg.nonce, msg.evt === 'ERROR' && (clean(msg.data && msg.data.message) || 'Discord error'), msg.data);
    }
  }

  setActivity(activity) {
    const nonce = crypto.randomUUID();
    const reply = this.wait(nonce);
    this.socket.write(encode(OP.FRAME, { cmd: 'SET_ACTIVITY', args: { pid: process.pid, activity }, nonce }));
    return reply;
  }

  fail(message) {
    if (this.closed) return;
    this.closed = true;
    this.error = message;
    for (const key of [...this.pending.keys()]) this.settle(key, message);
    if (this.socket) this.socket.destroy();
  }

  close() { this.fail('closed'); }
}

module.exports = { DiscordIPC };
