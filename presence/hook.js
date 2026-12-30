'use strict';
// Runs on Claude Code hook events. Records what KIND of thing is happening
// (never prompts, commands or file names) and makes sure the daemon is up.
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { commandGroup, language } = require('./groups');
const version = require('./version');

const startedAt = Date.now();
const env = process.env;
const dataDir = env.CLAUDE_PLUGIN_DATA;
const app = readJson(path.join(__dirname, '..', 'app.json')) || {};
const clientId = String(app.clientId || '').trim();

const TOOLS = {
  Edit: 'edit', Write: 'edit', MultiEdit: 'edit', NotebookEdit: 'edit',
  Read: 'read', Grep: 'search', Glob: 'search', LSP: 'search',
  Bash: 'shell', PowerShell: 'shell',
  WebSearch: 'web', WebFetch: 'web',
  Agent: 'delegate', Task: 'delegate',
  AskUserQuestion: 'waiting', ExitPlanMode: 'waiting',
};

const EXTRAS = ['value', 'saved', 'today', 'biggest'];

function statusFor(input) {
  switch (input.hook_event_name) {
    case 'SessionStart': return 'idle';
    case 'UserPromptSubmit': return 'think';
    case 'PreToolUse': {
      const s = TOOLS[input.tool_name] || 'tool';
      return s === 'shell' ? commandGroup(input.tool_input && input.tool_input.command) : s;
    }
    case 'PreCompact': return 'compact';
    case 'Notification':
      return input.notification_type === 'permission_prompt' ? 'waiting' : null;
    case 'Stop': case 'StopFailure': return 'idle';
    default: return null;
  }
}

function writeAtomic(file, value) {
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(value), { mode: 0o600 });
  try { fs.renameSync(tmp, file); } catch (e) { fs.rmSync(tmp, { force: true }); throw e; }
}

// The daemon gets only what it needs, so API keys in the shell stay out of it.
function childEnv() {
  const keep = ['PATH', 'HOME', 'USERPROFILE', 'SystemRoot', 'XDG_RUNTIME_DIR', 'TMPDIR', 'TMP', 'TEMP', 'TZ'];
  return Object.fromEntries(keep.filter((k) => env[k]).map((k) => [k, env[k]]));
}

function readJson(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; }
}

function main() {
  if (!dataDir) return;
  const configFile = path.join(dataDir, 'config.json');
  if (!clientId) { fs.rmSync(configFile, { force: true }); return; }

  const input = JSON.parse(fs.readFileSync(0, 'utf8'));
  const id = String(input.session_id || '').replace(/[^\w-]/g, '');
  if (!id) return;

  const sessions = path.join(dataDir, 'sessions');
  fs.mkdirSync(sessions, { recursive: true, mode: 0o700 });
  try { fs.chmodSync(dataDir, 0o700); } catch {}
  const file = path.join(sessions, `${id}.json`);

  if (input.hook_event_name === 'SessionEnd') { fs.rmSync(file, { force: true }); return; }

  const status = statusFor(input);
  if (!status) return;

  const showProject = env.CLAUDE_PLUGIN_OPTION_SHOW_PROJECT === 'true' || env.CLAUDE_PLUGIN_OPTION_SHOW_PROJECT === '1';
  const on = (key) => !['false', '0'].includes(env[`CLAUDE_PLUGIN_OPTION_${key}`]);
  const off = (key) => ['true', '1'].includes(env[`CLAUDE_PLUGIN_OPTION_${key}`]);
  const text = (key) => (env[`CLAUDE_PLUGIN_OPTION_${key}`] || '').trim();
  const config = {
    ...app,
    clientId,
    show: { stats: on('SHOW_STATS'), fun: on('SHOW_FUN'), streak: on('SHOW_STREAK'), addButton: on('SHOW_ADD_BUTTON'), context: off('SHOW_CONTEXT') },
    extra: EXTRAS.includes(text('EXTRA_STAT').toLowerCase()) ? text('EXTRA_STAT').toLowerCase() : 'off',
    link: { label: text('LINK_LABEL'), url: text('LINK_URL') },
  };
  const saved = readJson(configFile);
  config.version = saved && version.newer(saved.version, version.own()) ? saved.version : version.own();
  if (JSON.stringify(saved) !== JSON.stringify(config)) writeAtomic(configFile, config);

  const prev = readJson(file);
  if (prev && prev.at > startedAt) return; // a newer event already landed
  const root = env.CLAUDE_PROJECT_DIR || input.cwd || '';
  const lang = language(input.tool_input && input.tool_input.file_path) || (prev && prev.lang) || null;
  writeAtomic(file, {
    status,
    since: prev && prev.status === status ? prev.since || startedAt : startedAt,
    lang,
    window: (!input.agent_id && input.context_window && input.context_window.context_window_size) || (prev && prev.window) || 0,
    project: showProject ? path.basename(root) : '',
    transcript: input.transcript_path || (prev && prev.transcript) || '',
    // Subagent events carry the subagent's model, so skip those.
    model: (!input.agent_id && (typeof input.model === 'string' ? input.model : input.model && input.model.id)) || (prev && prev.model) || '',
    start: (prev && prev.start) || startedAt,
    at: startedAt,
    pid: process.ppid,
    // Two events from the same parent means it is Claude Code itself.
    pidStable: Boolean(prev && prev.pid === process.ppid),
  });

  let beat = 0;
  try { beat = fs.statSync(path.join(dataDir, 'daemon.lock')).mtimeMs; } catch {}
  if (Date.now() - beat > 15000) {
    spawn(process.execPath, [path.join(__dirname, 'daemon.js'), dataDir], {
      env: childEnv(),
      detached: true, stdio: 'ignore', windowsHide: true, cwd: dataDir,
    }).unref();
  }
}

// Presence is decoration: it must never disturb a coding session.
try { main(); } catch {}
