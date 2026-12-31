'use strict';
// One shared data folder for every agent Plum supports, so settings, streak
// and the background process stay in one place.
const fs = require('fs');
const path = require('path');
const os = require('os');

function dataDir(env = process.env) {
  if (env.PLUM_DATA_DIR) return path.resolve(env.PLUM_DATA_DIR);
  const home = env.HOME || env.USERPROFILE || os.homedir();
  return path.join(home, '.plum');
}

// Claude Code used to point CLAUDE_PLUGIN_DATA at its own plugin folder.
// Bring its small files over the first time the shared folder is used.
function prepareDataDir(env = process.env) {
  const dir = dataDir(env);
  const legacy = env.CLAUDE_PLUGIN_DATA && path.resolve(env.CLAUDE_PLUGIN_DATA);
  if (legacy && legacy !== path.resolve(dir)) {
    for (const name of ['config.json', 'journal.json', 'control.json']) {
      const from = path.join(legacy, name);
      const to = path.join(dir, name);
      try {
        if (!fs.existsSync(to) && fs.existsSync(from)) {
          fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
          fs.copyFileSync(from, to);
        }
      } catch {}
    }
  }
  return dir;
}

module.exports = { dataDir, prepareDataDir };
