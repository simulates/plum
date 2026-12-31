// OpenCode TUI part: remembers which sessions this terminal window has open
// and removes its marker when the window closes.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

function dataDir() {
  if (process.env.PLUM_DATA_DIR) return path.resolve(process.env.PLUM_DATA_DIR);
  const home = process.env.HOME || process.env.USERPROFILE || os.homedir();
  return path.join(home, '.plum');
}

export default {
  id: 'plum.tui',
  setup(context) {
    const dir = path.join(dataDir(), 'clients');
    const token = `${process.pid}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    const file = path.join(dir, `tui-${token}.json`);
    const sessions = new Set();
    let last = '';
    let written = false;

    function collect() {
      try {
        const route = context.ui && context.ui.router && context.ui.router.current ? context.ui.router.current() : null;
        if (route && route.type === 'session' && route.sessionID) sessions.add(route.sessionID);
        const tabs = context.ui && context.ui.tabs && context.ui.tabs.enabled && context.ui.tabs.enabled() ? context.ui.tabs.list() : null;
        if (Array.isArray(tabs)) for (const tab of tabs) if (tab && tab.sessionID) sessions.add(tab.sessionID);
      } catch {}
    }

    function save() {
      const list = [...sessions];
      const key = list.join('\n');
      if (key === last && written) return;
      last = key;
      try {
        fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
        const tmp = `${file}.tmp`;
        fs.writeFileSync(tmp, JSON.stringify({ pid: process.pid, at: Date.now(), sessions: list }), { mode: 0o600 });
        fs.renameSync(tmp, file);
        written = true;
      } catch {}
    }

    collect();
    save();
    const timer = setInterval(() => { collect(); save(); }, 1000);
    if (timer && typeof timer.unref === 'function') timer.unref();

    return () => {
      try { clearInterval(timer); } catch {}
      try { fs.rmSync(file, { force: true }); } catch {}
    };
  },
};
