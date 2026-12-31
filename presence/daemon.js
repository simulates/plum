'use strict';
// One background process per user. Holds the Discord connection and shows the
// most recently active coding session. Exits when no sessions remain.
const fs = require('fs');
const path = require('path');
const { DiscordIPC } = require('./ipc');
const { openSessions } = require('./clients');
const stats = require('./stats');
const version = require('./version');
const VERSION = version.own();
const { compose } = require('./compose');
const { Journal } = require('./journal');

const dataDir = process.argv[2];
if (!dataDir) process.exit(1);
const lockFile = path.join(dataDir, 'daemon.lock');
const sessionsDir = path.join(dataDir, 'sessions');
const statusFile = path.join(dataDir, 'status.json');

const TICK = 2000;
const MIN_GAP = 5000;            // Discord allows about 5 updates per 20s
const IDLE_EXIT = 30000;
const QUIET_LIMIT = 30 * 60000;  // used when Claude's process can't be tracked
const IDLE_HIDE = 15 * 60000;     // stop showing a session left idle
const HARD_LIMIT = 12 * 3600000;

const totals = new Map();

const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };

function acquireLock() {
  for (let i = 0; i < 2; i++) {
    try { fs.writeFileSync(lockFile, String(process.pid), { flag: 'wx', mode: 0o600 }); return true; } catch {}
    try { if (Date.now() - fs.statSync(lockFile).mtimeMs < 15000) return false; } catch {}
    fs.rmSync(lockFile, { force: true });
  }
  return false;
}

const ownsLock = () => {
  try { return fs.readFileSync(lockFile, 'utf8') === String(process.pid); } catch { return false; }
};

function currentSession() {
  let best = null;
  const all = [];
  let files = [];
  let open = null;
  try { files = fs.readdirSync(sessionsDir).filter((f) => f.endsWith('.json')); } catch {}
  for (const f of files) {
    const file = path.join(sessionsDir, f);
    const s = readJson(file);
    if (!s) continue;
    const age = Date.now() - s.at;
    let gone = age > HARD_LIMIT || (s.pidStable ? !alive(s.pid) : age > QUIET_LIMIT);
    // OpenCode's server can outlive the terminal window. Only keep an
    // OpenCode session while its TUI window has it open, or while work is
    // actively running (such as `opencode run`).
    if (!gone && s.agent === 'opencode') {
      if (!open) open = openSessions(dataDir);
      const id = f.slice(0, -5);
      if (!open.has(id) && (['idle', 'waiting'].includes(s.status) || age > QUIET_LIMIT)) gone = true;
    }
    if (gone) {
      fs.rmSync(file, { force: true });
      if (s.ownTranscript && s.transcript) { try { fs.rmSync(s.transcript, { force: true }); } catch {} }
      continue;
    }
    if (s.status === 'idle' && age > IDLE_HIDE) continue;
    all.push(s);
    if (!best || s.at > best.at) best = s;
  }
  if (best) best.open = all.length;
  return { best, all };
}

function totalsFor(session) {
  if (!session.transcript) return null;
  if (!totals.has(session.transcript)) totals.set(session.transcript, stats.empty());
  return stats.update(totals.get(session.transcript), session.transcript);
}

function activityFor(session, config, control) {
  const t = totalsFor(session);
  return compose({ session, config, control, stats: t || stats.empty(), journal: journal.view(), now: Date.now() });
}

if (!acquireLock()) process.exit(0);

const journal = new Journal(path.join(dataDir, 'journal.json'));
let ipc = null;
let clientId = '';
let retryAt = 0;
let retryDelay = 5000;
let lastSent = '';
let lastSentAt = 0;
let lastSeen = Date.now();
let busy = false;
let lastStatus = '';

function report(state, error) {
  const text = JSON.stringify({ state, error: error || '', activity: lastSent ? JSON.parse(lastSent) : null });
  if (text === lastStatus) return;
  lastStatus = text;
  try { fs.writeFileSync(statusFile, text, { mode: 0o600 }); } catch {}
}

function drop() { if (ipc) ipc.close(); ipc = null; lastSent = ''; }

function shutdown() {
  journal.save();
  drop();
  report('stopped');
  if (ownsLock()) fs.rmSync(lockFile, { force: true });
  process.exit(0);
}

async function tick() {
  if (busy) return;
  busy = true;
  try {
    if (!ownsLock()) { drop(); process.exit(0); }
    const now = new Date();
    fs.utimesSync(lockFile, now, now);

    const config = readJson(path.join(dataDir, 'config.json'));
    if (!config) return shutdown(); // presence switched off
    if (version.newer(config.version, VERSION)) return shutdown(); // updated: the next event starts the new one
    const control = readJson(path.join(dataDir, 'control.json')) || {};
    const { best: live, all } = currentSession();
    // Kept only for sessions whose settings ask for it.
    for (const s of all) {
      if (!['today', 'biggest'].includes(s.settings ? s.settings.extra : config.extra)) continue;
      const t = totalsFor(s);
      if (t) journal.record(s.transcript, t);
    }
    if (live) journal.tick(live.status !== 'idle' && live.status !== 'waiting');
    const session = control.hideUntil > Date.now() ? null : live;
    if (live) lastSeen = Date.now();
    if (!session) {
      drop();
      if (Date.now() - lastSeen > IDLE_EXIT) return shutdown();
      return;
    }

    if (config.clientId !== clientId) { drop(); clientId = config.clientId; retryAt = 0; retryDelay = 5000; }
    if (ipc && ipc.closed) { const e = ipc.error; drop(); report('disconnected', e); }
    if (!ipc) {
      if (Date.now() < retryAt) return;
      const next = new DiscordIPC(clientId);
      try { await next.connect(); ipc = next; retryDelay = 5000; report('connected'); }
      catch (e) {
        next.close();
        retryAt = Date.now() + retryDelay;
        retryDelay = Math.min(retryDelay * 2, 60000);
        report('disconnected', e.message);
        return;
      }
    }

    const activity = activityFor(session, config, control);
    const text = JSON.stringify(activity);
    if (text !== lastSent && Date.now() - lastSentAt >= MIN_GAP) {
      lastSentAt = Date.now();
      try { await ipc.setActivity(activity); lastSent = text; report('connected'); }
      catch (e) { report('connected', e.message); }
    }
  } catch {} finally { busy = false; }
}

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
setInterval(tick, TICK);
tick();
