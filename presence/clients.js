'use strict';
// OpenCode's background server outlives its terminal windows. The TUI plugin
// leaves a small marker with the sessions that window has open, so the daemon
// can tell when OpenCode closed.
const fs = require('fs');
const path = require('path');

const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
const clientsDir = (dataDir) => path.join(dataDir, 'clients');

function listClients(dataDir) {
  const dir = clientsDir(dataDir);
  let files = [];
  try { files = fs.readdirSync(dir).filter((f) => f.startsWith('tui-') && f.endsWith('.json')); } catch { return []; }
  const out = [];
  for (const f of files) {
    const file = path.join(dir, f);
    let c = null;
    try { c = JSON.parse(fs.readFileSync(file, 'utf8')); } catch {}
    if (!c || !Number.isFinite(c.pid) || !alive(c.pid)) {
      try { fs.rmSync(file, { force: true }); } catch {}
      continue;
    }
    out.push(c);
  }
  return out;
}

function openSessions(dataDir) {
  const open = new Set();
  for (const c of listClients(dataDir)) {
    if (Array.isArray(c.sessions)) for (const id of c.sessions) if (typeof id === 'string' && id) open.add(id);
  }
  return open;
}

function writeClient(dataDir, token, sessions) {
  const dir = clientsDir(dataDir);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const file = path.join(dir, `tui-${String(token).replace(/[^\w-]/g, '')}.json`);
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify({ pid: process.pid, at: Date.now(), sessions }), { mode: 0o600 });
  try { fs.renameSync(tmp, file); } catch (e) { try { fs.rmSync(tmp, { force: true }); } catch {} throw e; }
  return file;
}

function removeClientFile(file) {
  try { fs.rmSync(file, { force: true }); } catch {}
}

module.exports = { alive, clientsDir, listClients, openSessions, writeClient, removeClientFile };
