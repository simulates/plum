'use strict';
// Reads only new lines of a session transcript and keeps running totals.
// Nothing but numbers and the model ID leaves this file.
const fs = require('fs');
const { commandGroup, isCommit } = require('./groups');
const { price } = require('./prices');
const { day } = require('./journal');
const codex = require('./codex');
const CHUNK = 4 << 20;
const CODEX = new Set(['session_meta', 'turn_context', 'token_usage_record', 'event_msg', 'response_item', 'compacted', 'world_state', 'realtime_item']);

const empty = () => ({ offset: 0, model: '', tokens: 0, added: 0, removed: 0, commands: 0, lastId: '', lastUsage: 0, context: 0, baseContext: 0, window: 0,
  pending: {}, tasks: 0, done: {}, fails: 0, win: null, commitAt: 0, linesAt: 0,
  cost: 0, saved: 0, unpriced: 0, lastPrice: null, day: '', dayTokens: 0, usageTotal: null });

function toolUse(t, c) {
  const input = c.input || {};
  if (c.name === 'Bash' || c.name === 'PowerShell') {
    t.commands++;
    const kind = isCommit(input.command) ? 'commit' : commandGroup(input.command);
    if (kind === 'commit' || kind === 'test') t.pending[c.id] = kind;
  } else if (c.name === 'TaskCreate') {
    if (t.tasks && Object.keys(t.done).length >= t.tasks) { t.tasks = 0; t.done = {}; } // new list
    t.tasks++;
  } else if (c.name === 'TaskUpdate') {
    if (input.status === 'completed') t.done[input.taskId] = 1;
    else if (input.status === 'deleted') { t.tasks = Math.max(0, t.tasks - 1); delete t.done[input.taskId]; }
  } else if (c.name === 'TodoWrite' && Array.isArray(input.todos)) {
    t.tasks = input.todos.length;
    t.done = Object.fromEntries(input.todos.map((x, i) => [i, x]).filter(([, x]) => x && x.status === 'completed').map(([i]) => [i, 1]));
  }
}

function toolResult(t, c, at) {
  const kind = t.pending[c.tool_use_id];
  if (!kind) return;
  delete t.pending[c.tool_use_id];
  if (kind === 'commit') { if (!c.is_error) t.commitAt = at; return; }
  if (c.is_error) t.fails++;
  else { t.win = { at, rounds: t.fails }; t.fails = 0; }
}

// Dollar totals. A reply with no known price is counted, not guessed.
function addPrice(t, model, u, same) {
  const add = (p, sign) => { if (p) { t.cost += sign * p.cost; t.saved += sign * p.saved; } else t.unpriced += sign; };
  if (same) add(t.lastPrice, -1);
  // Claude Code's own notices carry a "<...>" model and use no tokens.
  t.lastPrice = String(model || '').startsWith('<') ? { cost: 0, saved: 0 } : price(model, u);
  add(t.lastPrice, 1);
}

function addPricePlain(t, model, u) {
  const p = String(model || '').startsWith('<') ? { cost: 0, saved: 0 } : price(model, u);
  if (p) { t.cost += p.cost; t.saved += p.saved; } else t.unpriced++;
}

// Compact events written by the OpenCode plugin. They hold numbers and kinds
// only, so commands and file paths never need to be stored here.
function addPlumLine(t, o) {
  const at = Number.isFinite(o.at) ? o.at : 0;
  switch (o.event) {
    case 'use':
      t.commands++;
      if (o.kind === 'commit' || o.kind === 'test') t.pending[o.id] = o.kind;
      break;
    case 'result': {
      const kind = t.pending[o.id];
      if (!kind) break;
      delete t.pending[o.id];
      if (kind === 'commit') { if (!o.error) t.commitAt = at; break; }
      if (o.error) t.fails++;
      else { t.win = { at, rounds: t.fails }; t.fails = 0; }
      break;
    }
    case 'lines': {
      const before = Math.floor(t.added / 1000);
      t.added += Math.max(0, o.added || 0);
      t.removed += Math.max(0, o.removed || 0);
      if (Math.floor(t.added / 1000) > before && at) t.linesAt = at;
      break;
    }
    case 'tasks': {
      const n = Math.max(0, o.tasks | 0);
      t.tasks = n;
      t.done = {};
      for (let i = 0; i < Math.min(n, o.done | 0); i++) t.done[i] = 1;
      break;
    }
    case 'usage': {
      const cur = {
        input: Math.max(0, o.input || 0),
        output: Math.max(0, (o.output || 0) + (o.reasoning || 0)),
        read: Math.max(0, o.read || 0),
        write: Math.max(0, o.write || 0),
      };
      const prev = t.usageTotal || { input: 0, output: 0, read: 0, write: 0 };
      const reset = cur.input < prev.input || cur.output < prev.output || cur.read < prev.read || cur.write < prev.write;
      const base = reset ? { input: 0, output: 0, read: 0, write: 0 } : prev;
      const d = { input: cur.input - base.input, output: cur.output - base.output, read: cur.read - base.read, write: cur.write - base.write };
      t.usageTotal = cur;
      if (o.model) t.model = o.model;
      if (o.window) t.window = o.window;
      const context = d.input + d.read + d.write;
      if (context > 0) t.context = context;
      const n = d.input + d.write + d.output;
      if (n <= 0) break;
      addPricePlain(t, t.model, { input_tokens: d.input, output_tokens: d.output, cache_read_input_tokens: d.read, cache_creation_input_tokens: d.write });
      if (at) {
        const today = day(new Date(at));
        if (today > t.day) { t.day = today; t.dayTokens = 0; }
        if (today === t.day) t.dayTokens += n;
      }
      t.tokens += n;
      break;
    }
    default:
  }
}

function addLine(t, line) {
  let o;
  try { o = JSON.parse(line); } catch { return; }
  if (!o) return;
  if (CODEX.has(o.type)) { codex.addLine(t, o); return; }
  if (o.type === 'plum') { addPlumLine(t, o); return; }
  if (o.isSidechain) return;
  const m = o.message;
  const at = Date.parse(o.timestamp) || 0;
  if (o.type === 'assistant' && m) {
    if (typeof m.model === 'string' && m.model && !m.model.startsWith('<')) t.model = m.model;
    const u = m.usage;
    if (u) {
      // Cache reads are left out: they re-count the same text every turn.
      const same = Boolean(m.id && m.id === t.lastId); // one reply spans several lines
      const base = same ? t.baseContext : t.context;
      // Without caching, the whole chat arrives as new input every turn, so
      // count only what was added since last time.
      const uncached = !u.cache_creation_input_tokens && !u.cache_read_input_tokens;
      const input = uncached ? Math.max(0, (u.input_tokens || 0) - base) : (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0);
      const n = input + (u.output_tokens || 0);
      addPrice(t, m.model, u, same);
      if (at) {
        const today = day(new Date(at));
        if (today > t.day) { t.day = today; t.dayTokens = 0; }
        if (today === t.day) t.dayTokens += n - (same ? t.lastUsage : 0);
      }
      if (same) t.tokens -= t.lastUsage;
      t.baseContext = base;
      t.tokens += n;
      t.lastId = m.id || '';
      t.lastUsage = n;
      t.context = (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) + (u.cache_read_input_tokens || 0);
    }
    for (const c of Array.isArray(m.content) ? m.content : []) {
      if (c && c.type === 'tool_use') toolUse(t, c);
    }
  }
  if (o.type === 'user' && m && Array.isArray(m.content)) {
    for (const c of m.content) if (c && c.type === 'tool_result') toolResult(t, c, at);
  }
  const before = t.added;
  const r = o.toolUseResult;
  if (r && Array.isArray(r.structuredPatch)) {
    for (const h of r.structuredPatch) for (const l of (h && h.lines) || []) {
      if (l[0] === '+') t.added++; else if (l[0] === '-') t.removed++;
    }
    if (r.type === 'create' && !r.structuredPatch.length && typeof r.content === 'string' && r.content) {
      t.added += r.content.replace(/\n$/, '').split('\n').length;
    }
  }
  if (Math.floor(t.added / 1000) > Math.floor(before / 1000)) t.linesAt = at;
}

function update(t, file) {
  let fd;
  try {
    fd = fs.openSync(file, 'r');
    const size = fs.fstatSync(fd).size;
    if (size < t.offset) Object.assign(t, empty());
    while (t.offset < size) {
      const buf = Buffer.alloc(Math.min(CHUNK, size - t.offset));
      const n = fs.readSync(fd, buf, 0, buf.length, t.offset);
      if (!n) break;
      // Stop at the last newline so characters and lines are never split.
      const end = buf.lastIndexOf(10, n - 1);
      if (end < 0) {
        if (n < CHUNK) break;
        t.offset += n; // a single enormous line: skip it
        continue;
      }
      for (const line of buf.toString('utf8', 0, end).split('\n')) if (line) addLine(t, line);
      t.offset += end + 1;
    }
  } catch {} finally { if (fd !== undefined) fs.closeSync(fd); }
  return t;
}

const BRANDS = { deepseek: 'DeepSeek', gpt: 'GPT', glm: 'GLM', qwen: 'Qwen', kimi: 'Kimi', gemini: 'Gemini', gemma: 'Gemma', llama: 'Llama', mistral: 'Mistral', devstral: 'Devstral', codestral: 'Codestral', grok: 'Grok', minimax: 'MiniMax' };
const VARIANTS = { flash: 'Flash', pro: 'Pro', mini: 'Mini', max: 'Max', lite: 'Lite', turbo: 'Turbo', air: 'Air', coder: 'Coder', chat: 'Chat', reasoner: 'Reasoner', thinking: 'Thinking' };
function modelName(id) {
  const s = String(id || '');
  if (!s || s.startsWith('<')) return '';
  const cap = (w) => w[0].toUpperCase() + w.slice(1);
  let m = /claude-([a-z]+)-(\d+)(?:-(\d{1,2}))?(?!\d)/.exec(s);
  if (m) return `${cap(m[1])} ${m[2]}${m[3] ? `.${m[3]}` : ''}`;
  m = /claude-(\d+)(?:-(\d{1,2}))?-([a-z]+)/.exec(s);
  if (m) return `${cap(m[3])} ${m[1]}${m[2] ? `.${m[2]}` : ''}`;
  // Other IDs can hold private deployment names, so show only a known family,
  // its version number and a known public tier word. Prefer a versioned match.
  const re = new RegExp(`(?:^|[/.])(${Object.keys(BRANDS).join('|')})(?:[-_]?v?(\\d{1,2}(?:\\.\\d{1,2})?))?(?![a-z0-9])`, 'gi');
  let best = null, suffix = '';
  while ((m = re.exec(s))) {
    if (!best || m[2]) {
      best = m;
      suffix = '';
      if (m[2]) {
        const v = /^[-_ ]([a-z]+)(?![a-z0-9])/i.exec(s.slice(re.lastIndex));
        if (v && Object.hasOwn(VARIANTS, v[1].toLowerCase())) suffix = ` ${VARIANTS[v[1].toLowerCase()]}`;
      }
    }
    if (best && best[2]) break;
  }
  return best ? `${BRANDS[best[1].toLowerCase()]}${best[2] ? ` ${best[2]}` : ''}${suffix}` : 'Custom model';
}

function short(n) {
  if (n < 1000) return String(n);
  if (n < 999500) return `${(n / 1000).toFixed(n < 99950 ? 1 : 0)}K`;
  return `${(n / 1e6).toFixed(1)}M`;
}

module.exports = { empty, update, modelName, short };
