'use strict';
// Runs on agent events (Claude Code hooks, Codex hooks, or called by the
// OpenCode plugin). Records what KIND of thing is happening (never prompts,
// commands or file names) and makes sure the daemon is up.
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { commandGroup, language } = require('./groups');
const { prepareDataDir } = require('./paths');
const version = require('./version');

const EXTRAS = ['value', 'saved', 'today', 'biggest'];

// Names differ a little between agents; everything ends up as one of the
// status names used by app.json.
const TOOLS = {
  edit: 'edit', write: 'edit', multiedit: 'edit', notebookedit: 'edit', apply_patch: 'edit', patch: 'edit',
  read: 'read', read_file: 'read',
  grep: 'search', glob: 'search', lsp: 'search', search: 'search', list: 'search', find: 'search',
  bash: 'shell', powershell: 'shell', shell: 'shell', exec: 'shell', exec_command: 'shell',
  websearch: 'web', webfetch: 'web', web_search: 'web', web_fetch: 'web',
  agent: 'delegate', task: 'delegate', spawn_agent: 'delegate', subagent: 'delegate',
  askuserquestion: 'waiting', exitplanmode: 'waiting', request_user_input: 'waiting', question: 'waiting',
};

function mcpStatus(key) {
  if (/(search|grep|glob|find|list|query|lookup)/.test(key)) return 'search';
  if (/(web|fetch|browse|http)/.test(key)) return 'web';
  if (/(read|get|view|cat|open)/.test(key) && !/(write|edit|create|update)/.test(key)) return 'read';
  if (/(write|edit|create|update|delete|remove|move|rename|patch)/.test(key)) return 'edit';
  return 'tool';
}

function toolStatus(name, input) {
  const key = String(name || '').toLowerCase();
  const s = TOOLS[key] || (key.startsWith('mcp__') ? mcpStatus(key) : 'tool');
  return s === 'shell' ? commandGroup(input && input.command) : s;
}

function statusFor(input) {
  switch (input.hook_event_name) {
    case 'SessionStart': return 'idle';
    case 'UserPromptSubmit': return 'think';
    case 'PreToolUse': return toolStatus(input.tool_name, input.tool_input);
    case 'PostToolUse': return 'think';
    case 'PermissionRequest': return 'waiting';
    case 'PreCompact': return 'compact';
    // Nothing follows a compaction the user asked for.
    case 'PostCompact': return input.trigger === 'manual' ? 'idle' : 'think';
    case 'Notification':
      return input.notification_type === 'permission_prompt' ? 'waiting' : null;
    case 'Stop': case 'StopFailure': case 'Interrupt': return 'idle';
    default: return null;
  }
}

function languageFromInput(name, input) {
  const f = input && typeof input === 'object' ? input : {};
  const hit = language(f.file_path || f.filePath || f.path || f.file || f.target_file);
  if (hit) return hit;
  // Codex's apply_patch carries the patch text in tool_input.command.
  const key = String(name || '').toLowerCase();
  if (!['apply_patch', 'patch'].includes(key)) return null;
  const text = typeof f.command === 'string' ? f.command : (typeof f.patch === 'string' ? f.patch : '');
  if (!text) return null;
  let last = null;
  const re = /\*\*\* (?:Add|Update|Delete) File: ([^\n]+)/g;
  let m;
  while ((m = re.exec(text))) last = language(m[1].trim()) || last;
  return last;
}

function writeAtomic(file, value) {
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(value), { mode: 0o600 });
  try { fs.renameSync(tmp, file); } catch (e) { fs.rmSync(tmp, { force: true }); throw e; }
}

// The daemon gets only what it needs, so API keys in the shell stay out of it.
function childEnv(env) {
  const keep = ['PATH', 'HOME', 'USERPROFILE', 'SystemRoot', 'XDG_RUNTIME_DIR', 'TMPDIR', 'TMP', 'TEMP', 'TZ'];
  return Object.fromEntries(keep.filter((k) => env[k]).map((k) => [k, env[k]]));
}

function readJson(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; }
}

function defaultConfig(app, clientId) {
  return {
    ...app,
    clientId,
    show: { stats: true, fun: true, streak: true, addButton: true, context: false, project: false },
    extra: 'off',
    link: { label: '', url: '' },
  };
}

function configFromEnv(env, app, clientId) {
  const showProject = env.CLAUDE_PLUGIN_OPTION_SHOW_PROJECT === 'true' || env.CLAUDE_PLUGIN_OPTION_SHOW_PROJECT === '1';
  const on = (key) => !['false', '0'].includes(env[`CLAUDE_PLUGIN_OPTION_${key}`]);
  const off = (key) => ['true', '1'].includes(env[`CLAUDE_PLUGIN_OPTION_${key}`]);
  const text = (key) => (env[`CLAUDE_PLUGIN_OPTION_${key}`] || '').trim();
  return {
    ...app,
    clientId,
    show: { stats: on('SHOW_STATS'), fun: on('SHOW_FUN'), streak: on('SHOW_STREAK'), addButton: on('SHOW_ADD_BUTTON'), context: off('SHOW_CONTEXT'), project: showProject },
    extra: EXTRAS.includes(text('EXTRA_STAT').toLowerCase()) ? text('EXTRA_STAT').toLowerCase() : 'off',
    link: { label: text('LINK_LABEL'), url: text('LINK_URL') },
  };
}

function applyOptions(config, options) {
  const c = { ...config, show: { ...config.show }, link: { ...config.link } };
  const set = (key, field) => { if (Object.hasOwn(options, key)) c.show[field] = Boolean(options[key]); };
  set('showProject', 'project');
  set('showStats', 'stats');
  set('showContext', 'context');
  set('showFun', 'fun');
  set('showStreak', 'streak');
  set('showAddButton', 'addButton');
  if (Object.hasOwn(options, 'extraStat')) {
    const e = String(options.extraStat || '').toLowerCase();
    c.extra = EXTRAS.includes(e) ? e : 'off';
  }
  if (Object.hasOwn(options, 'linkLabel')) c.link.label = String(options.linkLabel || '').trim();
  if (Object.hasOwn(options, 'linkUrl')) c.link.url = String(options.linkUrl || '').trim();
  return c;
}

function detectAgent(env, input, opts) {
  if (opts && opts.agent) return opts.agent;
  if (env.PLUM_AGENT) return env.PLUM_AGENT;
  if (env.PLUGIN_ROOT && env.PLUGIN_DATA) return 'codex';
  if (input && (input.turn_id || ['PermissionRequest', 'Interrupt', 'PostCompact'].includes(input.hook_event_name))) return 'codex';
  return 'claude';
}

function record(input, env = process.env, opts = {}) {
  const startedAt = Date.now();
  const dataDir = opts.dataDir || prepareDataDir(env);
  const configFile = path.join(dataDir, 'config.json');
  const app = readJson(path.join(__dirname, '..', 'app.json')) || {};
  const clientId = String(app.clientId || '').trim();
  if (!clientId) { fs.rmSync(configFile, { force: true }); return; }
  if (!input || typeof input !== 'object') return;

  const id = String(input.session_id || '').replace(/[^\w-]/g, '');
  if (!id) return;

  const sessions = path.join(dataDir, 'sessions');
  fs.mkdirSync(sessions, { recursive: true, mode: 0o700 });
  try { fs.chmodSync(dataDir, 0o700); } catch {}
  const file = path.join(sessions, `${id}.json`);

  if (input.hook_event_name === 'SessionEnd') {
    const prev = readJson(file);
    fs.rmSync(file, { force: true });
    if (prev && prev.ownTranscript && prev.transcript) { try { fs.rmSync(prev.transcript, { force: true }); } catch {} }
    return;
  }

  const status = opts.status || statusFor(input);
  if (!status) return;

  const saved = readJson(configFile);
  const agent = detectAgent(env, input, opts);
  let config;
  // Claude Code owns the shared settings. A setting it no longer passes is back
  // to its default. Other agents only read what was saved.
  if (agent === 'claude') {
    config = configFromEnv(env, app, clientId);
  } else {
    const base = saved ? { ...app, ...saved, clientId, show: { ...defaultConfig(app, clientId).show, ...(saved.show || {}) }, link: { ...defaultConfig(app, clientId).link, ...(saved.link || {}) } }
      : defaultConfig(app, clientId);
    config = { ...base, ...app, clientId };
  }
  config.version = saved && version.newer(saved.version, version.own()) ? saved.version : version.own();
  if (JSON.stringify(saved) !== JSON.stringify(config)) writeAtomic(configFile, config);

  const prev = readJson(file);
  if (prev && prev.at > startedAt) return; // a newer event already landed
  // An agent's own options stay with its sessions, so turning something on in
  // one never turns it on in another.
  const own = opts.options && typeof opts.options === 'object' && Object.keys(opts.options).length ? applyOptions(config, opts.options) : null;
  const { show } = own || config;
  // Claude Code's cwd moves with the session, so prefer the project folder.
  const root = (agent === 'claude' && env.CLAUDE_PROJECT_DIR) || input.cwd || '';
  const lang = languageFromInput(input.tool_name, input.tool_input) || (prev && prev.lang) || null;
  const rawModel = typeof input.model === 'string' ? input.model : input.model && input.model.id;
  writeAtomic(file, {
    status,
    since: prev && prev.status === status ? prev.since || startedAt : startedAt,
    lang,
    window: opts.window || (!input.agent_id && input.context_window && input.context_window.context_window_size) || (prev && prev.window) || 0,
    project: show.project ? path.basename(root) : '',
    transcript: input.transcript_path || opts.transcript || (prev && prev.transcript) || '',
    // Subagent events carry the subagent's model, so skip those.
    model: (!input.agent_id && rawModel) || (prev && prev.model) || '',
    start: (prev && prev.start) || startedAt,
    at: startedAt,
    pid: opts.pid || process.ppid,
    // Two events from the same parent means it is the agent itself.
    pidStable: opts.pid ? true : Boolean(prev && prev.pid === process.ppid),
    agent,
    ...(own ? { settings: { show: own.show, extra: own.extra, link: own.link } } : {}),
    ...(agent === 'opencode' || opts.ownTranscript ? { ownTranscript: true } : {}),
  });

  let beat = 0;
  try { beat = fs.statSync(path.join(dataDir, 'daemon.lock')).mtimeMs; } catch {}
  if (opts.daemon !== false && Date.now() - beat > 15000) {
    // Inside the OpenCode server (Bun), process.execPath is OpenCode itself.
    const node = opts.node || (process.versions.bun ? 'node' : process.execPath);
    const child = spawn(node, [path.join(__dirname, 'daemon.js'), dataDir], {
      env: childEnv(env),
      detached: true, stdio: 'ignore', windowsHide: true, cwd: dataDir,
    });
    child.on('error', () => {}); // no Node.js: no card, but never a crash
    child.unref();
  }
}

function main() {
  const argv = process.argv.slice(2);
  let agent = '';
  for (let i = 0; i < argv.length; i++) if (argv[i] === '--agent' && argv[i + 1]) agent = argv[++i];
  try {
    const input = JSON.parse(fs.readFileSync(0, 'utf8'));
    record(input, process.env, agent ? { agent } : {});
  } catch {}
}

// Presence is decoration: it must never disturb a coding session.
if (require.main === module) main();

module.exports = { record, statusFor, detectAgent, resolveDataDir: prepareDataDir };
