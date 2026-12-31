'use strict';
// Usage: node doctor.js [plugin data dir]
const fs = require('fs');
const path = require('path');
const { DiscordIPC } = require('./ipc');
const { prepareDataDir } = require('./paths');
const dir = process.argv[2] || prepareDataDir(process.env);
const read = (f) => { try { return JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); } catch { return null; } };

(async () => {
  console.log(`Node ${process.version} on ${process.platform}`);
  const config = read('config.json');
  if (!config) {
    console.log('Nothing recorded yet. Send a message in Claude Code, Codex or OpenCode and try again. If this persists, app.json in the plugin has no Discord application ID.');
    return;
  }
  let running = false;
  try { running = Date.now() - fs.statSync(path.join(dir, 'daemon.lock')).mtimeMs < 15000; } catch {}
  console.log(`Background process: ${running ? 'running' : 'not running'}`);
  const status = read('status.json');
  if (status) console.log(`Last state: ${status.state}${status.error ? ` (${status.error})` : ''}`);
  const ipc = new DiscordIPC(config.clientId);
  try { await ipc.connect(); console.log('Discord accepted the application ID.'); }
  catch (e) { console.log(`Problem: ${e.message}`); }
  ipc.close();
})();
