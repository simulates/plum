// OpenCode plugin that feeds Plum's shared session notes and a tiny local
// record of counts. It never sends prompts, replies, code, commands or paths.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const hook = require('../presence/hook.js');
const { prepareDataDir } = require('../presence/paths.js');
const { commandGroup, isCommit } = require('../presence/groups.js');

const dataDir = prepareDataDir(process.env);
const transcripts = path.join(dataDir, 'transcripts');

const FILE_KEYS = ['filePath', 'file_path', 'path', 'file', 'target', 'target_file'];
const EDIT_TOOLS = new Set(['edit', 'write', 'patch', 'apply_patch', 'multiedit']);
const SHELL_TOOLS = new Set(['shell', 'bash', 'powershell', 'exec', 'exec_command']);
const READ_TOOLS = new Set(['read', 'read_file', 'readfile']);
const SEARCH_TOOLS = new Set(['grep', 'glob', 'search', 'list', 'find', 'codesearch', 'lsp']);
const WEB_TOOLS = new Set(['webfetch', 'websearch', 'web_fetch', 'web_search']);
const DELEGATE_TOOLS = new Set(['task', 'agent', 'subagent', 'spawn_agent']);
const WAIT_TOOLS = new Set(['question', 'request_user_input', 'askuserquestion']);

function num(v) {
  return Number.isFinite(v) && v > 0 ? v : 0;
}

function fileField(input) {
  if (!input || typeof input !== 'object') return '';
  for (const k of FILE_KEYS) {
    const v = input[k];
    if (typeof v === 'string' && v) return v;
  }
  return '';
}

function hookTool(name, input) {
  const key = String(name || '').toLowerCase();
  const obj = input && typeof input === 'object' ? input : {};
  if (SHELL_TOOLS.has(key)) return { tool_name: 'Bash', tool_input: { command: String(obj.command || obj.cmd || '') } };
  if (EDIT_TOOLS.has(key)) return { tool_name: 'Edit', tool_input: { file_path: fileField(obj) } };
  if (READ_TOOLS.has(key)) return { tool_name: 'Read', tool_input: { file_path: fileField(obj) } };
  if (SEARCH_TOOLS.has(key)) return { tool_name: 'Grep', tool_input: {} };
  if (WEB_TOOLS.has(key)) return { tool_name: 'WebFetch', tool_input: {} };
  if (DELEGATE_TOOLS.has(key)) return { tool_name: 'Task', tool_input: {} };
  if (WAIT_TOOLS.has(key)) return { tool_name: 'AskUserQuestion', tool_input: {} };
  if (key.startsWith('mcp__')) return { tool_name: name, tool_input: {} };
  return { tool_name: 'Tool', tool_input: fileField(obj) ? { file_path: fileField(obj) } : {} };
}

function countLines(text) {
  const s = String(text || '');
  if (!s) return 0;
  return s.replace(/\r\n/g, '\n').replace(/\n$/, '').split('\n').length;
}

function lineCounts(key, input, dir) {
  const obj = input && typeof input === 'object' ? input : {};
  if (key === 'edit' || key === 'multiedit') {
    const oldS = obj.oldString ?? obj.old_string ?? obj.old ?? '';
    const newS = obj.newString ?? obj.new_string ?? obj.new ?? '';
    if (!oldS && !newS) return null;
    return { added: countLines(newS), removed: countLines(oldS) };
  }
  if (key === 'write' || key === 'create') {
    const content = obj.content ?? obj.text ?? '';
    let old = '';
    const fp = fileField(obj);
    if (fp) {
      try {
        const full = path.isAbsolute(fp) ? fp : path.join(dir || process.cwd(), fp);
        old = fs.readFileSync(full, 'utf8');
      } catch {}
    }
    return { added: countLines(content), removed: countLines(old) };
  }
  if (key === 'patch' || key === 'apply_patch') {
    const text = String(obj.patch || obj.command || obj.input || '');
    let added = 0, removed = 0;
    for (const line of text.split('\n')) {
      if (line.startsWith('+++') || line.startsWith('---') || line.startsWith('***')) continue;
      if (line.startsWith('+')) added++;
      else if (line.startsWith('-')) removed++;
    }
    return { added, removed };
  }
  return null;
}

function toolFailed(event) {
  if (event.status === 'error') return true;
  const meta = event.result && event.result.metadata;
  if (!meta || typeof meta !== 'object') return false;
  if (typeof meta.exit === 'number') return meta.exit !== 0;
  if (typeof meta.exitCode === 'number') return meta.exitCode !== 0;
  return false;
}

function sameDir(a, b) {
  if (!a || !b) return false;
  const x = path.resolve(a), y = path.resolve(b);
  return process.platform === 'win32' ? x.toLowerCase() === y.toLowerCase() : x === y;
}

export default {
  id: 'plum',
  async setup(ctx) {
    const locationDir = (ctx.location && ctx.location.directory) || '';
    const sessions = new Map();
    const pendingEdits = new Map();
    const modelWindows = new Map();
    let modelsPromise = null;

    function transcriptFile(id) {
      return path.join(transcripts, `opencode-${String(id).replace(/[^\w-]/g, '')}.jsonl`);
    }

    function slot(id) {
      let s = sessions.get(id);
      if (!s) {
        s = { id, directory: locationDir, parentID: null, model: '', modelRef: null, window: 0, infoLoaded: false, file: transcriptFile(id) };
        sessions.set(id, s);
      }
      return s;
    }

    function isIgnored(s) {
      if (!s) return true;
      if (s.parentID) return true;
      if (locationDir && s.directory && !sameDir(s.directory, locationDir)) return true;
      return false;
    }

    async function loadModelWindow(s) {
      const ref = s.modelRef;
      if (!ref || !ref.providerID || !ref.id) return;
      const key = `${ref.providerID}/${ref.id}`;
      if (modelWindows.has(key)) { s.window = modelWindows.get(key) || s.window || 0; return; }
      try {
        if (!modelsPromise) modelsPromise = Promise.resolve(ctx.model && ctx.model.list ? ctx.model.list() : null).catch(() => null);
        const res = await modelsPromise;
        const list = res && Array.isArray(res.data) ? res.data : (Array.isArray(res) ? res : []);
        const m = list.find((x) => x && x.providerID === ref.providerID && (x.id === ref.id || x.modelID === ref.id))
          || list.find((x) => x && (x.id === ref.id || x.modelID === ref.id));
        const w = m && m.limit && Number(m.limit.context);
        modelWindows.set(key, Number.isFinite(w) && w > 0 ? w : 0);
        if (Number.isFinite(w) && w > 0) s.window = w;
      } catch {}
    }

    function setModel(s, ref) {
      if (!ref) return;
      const id = typeof ref === 'string' ? ref : ref.id;
      if (!id) return;
      s.model = String(id);
      if (typeof ref === 'object' && ref.providerID) {
        s.modelRef = { providerID: ref.providerID, id: ref.id };
        void loadModelWindow(s);
      }
    }

    function applyInfo(s, info) {
      if (!info || typeof info !== 'object') return;
      if (info.location && info.location.directory) s.directory = info.location.directory;
      if (info.parentID) s.parentID = info.parentID;
      if (info.model) setModel(s, info.model);
      s.infoLoaded = true;
    }

    async function ensureSession(id) {
      const s = slot(id);
      if (s.infoLoaded) return s;
      try {
        if (ctx.session && ctx.session.get) {
          const info = await ctx.session.get({ sessionID: id });
          applyInfo(s, info);
        }
      } catch {}
      s.infoLoaded = true;
      return s;
    }

    function append(s, record) {
      try {
        fs.mkdirSync(transcripts, { recursive: true, mode: 0o700 });
        fs.appendFileSync(s.file, `${JSON.stringify(record)}\n`, { mode: 0o600 });
      } catch {}
    }

    function emit(s, extra) {
      try {
        const input = {
          session_id: s.id,
          cwd: s.directory || locationDir,
          transcript_path: s.file,
          ...(s.model ? { model: s.model } : {}),
          ...(s.window ? { context_window: { context_window_size: s.window } } : {}),
          ...extra,
        };
        hook.record(input, process.env, { agent: 'opencode', pid: process.pid, dataDir, options: ctx.options });
      } catch {}
    }

    function endSession(s) {
      try { hook.record({ session_id: s.id, hook_event_name: 'SessionEnd' }, process.env, { agent: 'opencode', pid: process.pid, dataDir }); } catch {}
      try { fs.rmSync(s.file, { force: true }); } catch {}
      sessions.delete(s.id);
    }

    const controller = new AbortController();
    void (async () => {
      try {
        const stream = ctx.event.subscribe({
          types: ['session.created', 'session.status', 'session.idle', 'session.deleted', 'session.archived', 'session.usage.updated', 'session.model.selected', 'permission.asked', 'permission.replied', 'session.compaction.started', 'session.compaction.ended'],
          signal: controller.signal,
        });
        for await (const event of stream) {
          try {
            if (!event || !event.type) continue;
            const loc = event.location && event.location.directory;
            if (loc && locationDir && !sameDir(loc, locationDir)) continue;
            const data = event.data || {};
            const id = data.sessionID || data.id;
            if (!id) continue;
            if (event.type === 'session.created') {
              const s = slot(id);
              const dir = data.location && (data.location.directory || (data.location.project && data.location.project.directory));
              if (dir) s.directory = dir;
              if (data.parentID) s.parentID = data.parentID;
              if (data.model) setModel(s, data.model);
              s.infoLoaded = true;
              if (!isIgnored(s)) emit(s, { hook_event_name: 'SessionStart' });
            } else if (event.type === 'session.status') {
              const s = await ensureSession(id);
              if (isIgnored(s)) continue;
              if (data.status && data.status.type === 'idle') emit(s, { hook_event_name: 'Stop' });
            } else if (event.type === 'session.idle') {
              const s = await ensureSession(id);
              if (!isIgnored(s)) emit(s, { hook_event_name: 'Stop' });
            } else if (event.type === 'session.deleted' || event.type === 'session.archived') {
              const s = await ensureSession(id);
              if (!isIgnored(s)) endSession(s);
              else sessions.delete(id);
            } else if (event.type === 'session.model.selected') {
              const s = await ensureSession(id);
              if (!isIgnored(s) && data.model) setModel(s, data.model);
            } else if (event.type === 'session.usage.updated') {
              const s = await ensureSession(id);
              if (isIgnored(s)) continue;
              const t = data.tokens || {};
              const cache = t.cache || {};
              append(s, {
                type: 'plum', event: 'usage', at: event.created || Date.now(), model: s.model || '', window: s.window || 0,
                input: num(t.input), output: num(t.output), reasoning: num(t.reasoning), read: num(cache.read), write: num(cache.write),
              });
            } else if (event.type === 'permission.asked') {
              const s = await ensureSession(id);
              if (!isIgnored(s)) emit(s, { hook_event_name: 'PermissionRequest' });
            } else if (event.type === 'permission.replied') {
              const s = await ensureSession(id);
              if (!isIgnored(s)) emit(s, { hook_event_name: 'PostToolUse' });
            } else if (event.type === 'session.compaction.started') {
              const s = await ensureSession(id);
              if (!isIgnored(s)) emit(s, { hook_event_name: 'PreCompact' });
            } else if (event.type === 'session.compaction.ended') {
              const s = await ensureSession(id);
              if (!isIgnored(s)) emit(s, { hook_event_name: 'PostCompact' });
            }
          } catch {}
        }
      } catch {}
    })();

    await ctx.tool.hook('execute.before', async (event) => {
      try {
        const s = await ensureSession(event.sessionID);
        if (isIgnored(s)) return;
        const key = String(event.tool || '').toLowerCase();
        const input = event.input && typeof event.input === 'object' ? event.input : {};
        const id = String(event.id || event.messageID || '');
        if (SHELL_TOOLS.has(key) && id) {
          const cmd = String(input.command || input.cmd || '');
          const kind = isCommit(cmd) ? 'commit' : commandGroup(cmd);
          append(s, { type: 'plum', event: 'use', at: Date.now(), id, kind });
        } else if (id && (key.includes('todo') || key.includes('plan'))) {
          const todos = Array.isArray(input.todos) ? input.todos : (Array.isArray(input.plan) ? input.plan : null);
          if (todos) {
            const done = todos.filter((x) => x && ['completed', 'complete'].includes(String(x.status))).length;
            append(s, { type: 'plum', event: 'tasks', at: Date.now(), tasks: todos.length, done });
          }
        } else if (EDIT_TOOLS.has(key) && id) {
          const counts = lineCounts(key, input, s.directory);
          if (counts) pendingEdits.set(id, counts);
        }
        const mapped = hookTool(event.tool, input);
        emit(s, { hook_event_name: 'PreToolUse', tool_name: mapped.tool_name, tool_input: mapped.tool_input });
      } catch {}
    });

    await ctx.tool.hook('execute.after', async (event) => {
      try {
        const s = await ensureSession(event.sessionID);
        if (isIgnored(s)) return;
        const key = String(event.tool || '').toLowerCase();
        const input = event.input && typeof event.input === 'object' ? event.input : {};
        const id = String(event.id || event.messageID || '');
        if (SHELL_TOOLS.has(key) && id) {
          append(s, { type: 'plum', event: 'result', at: Date.now(), id, error: toolFailed(event) });
        } else if (EDIT_TOOLS.has(key) && id) {
          const counts = pendingEdits.get(id);
          pendingEdits.delete(id);
          if (counts && event.status !== 'error') append(s, { type: 'plum', event: 'lines', at: Date.now(), added: counts.added, removed: counts.removed });
        }
        const mapped = hookTool(event.tool, input);
        emit(s, { hook_event_name: 'PostToolUse', tool_name: mapped.tool_name, tool_input: mapped.tool_input });
      } catch {}
    });

    await ctx.session.hook('prompt', async (event) => {
      try {
        const id = event && event.sessionID;
        if (!id) return;
        const s = await ensureSession(id);
        if (!isIgnored(s)) emit(s, { hook_event_name: 'UserPromptSubmit' });
      } catch {}
    });

    await ctx.session.hook('context', async (event) => {
      try {
        const id = event && event.sessionID;
        if (!id) return;
        const s = await ensureSession(id);
        if (isIgnored(s)) return;
        if (event.model) setModel(s, event.model);
        emit(s, { hook_event_name: 'PostToolUse' });
      } catch {}
    });

    return () => {
      controller.abort();
      pendingEdits.clear();
    };
  },
};
