'use strict';
// Reads only new lines of a session transcript and keeps running totals.
// Nothing but numbers and the model ID leaves this file.
const fs = require('fs');
const { commandGroup, isCommit } = require('./groups');
const { price } = require('./prices');
const { day } = require('./journal');
const CHUNK = 4 << 20;

const empty = () => ({ offset: 0, model: '', tokens: 0, added: 0, removed: 0, commands: 0, lastId: '', lastUsage: 0, context: 0, baseContext: 0,
  pending: {}, tasks: 0, done: {}, fails: 0, win: null, commitAt: 0, linesAt: 0,
  cost: 0, saved: 0, unpriced: 0, lastPrice: null, day: '', dayTokens: 0 });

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

function addLine(t, line) {
  let o;
  try { o = JSON.parse(line); } catch { return; }
  if (!o || o.isSidechain) return;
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
function modelName(id) {
  const s = String(id || '');
  if (!s || s.startsWith('<')) return '';
  const cap = (w) => w[0].toUpperCase() + w.slice(1);
  let m = /claude-([a-z]+)-(\d+)(?:-(\d{1,2}))?(?!\d)/.exec(s);
  if (m) return `${cap(m[1])} ${m[2]}${m[3] ? `.${m[3]}` : ''}`;
  m = /claude-(\d+)(?:-(\d{1,2}))?-([a-z]+)/.exec(s);
  if (m) return `${cap(m[3])} ${m[1]}${m[2] ? `.${m[2]}` : ''}`;
  // Other IDs can hold private deployment names, so show only a known family
  // and its version number, never the rest.
  m = new RegExp(`(?:^|[/.])(${Object.keys(BRANDS).join('|')})(?:[-_]?v?(\\d{1,2}(?:\\.\\d{1,2})?))?(?![a-z0-9])`, 'i').exec(s);
  return m ? `${BRANDS[m[1].toLowerCase()]}${m[2] ? ` ${m[2]}` : ''}` : 'Custom model';
}

function short(n) {
  if (n < 1000) return String(n);
  if (n < 999500) return `${(n / 1000).toFixed(n < 99950 ? 1 : 0)}K`;
  return `${(n / 1e6).toFixed(1)}M`;
}

module.exports = { empty, update, modelName, short };
