'use strict';
// Reads Codex rollout JSONL lines and keeps the same kind of running totals as
// the Claude Code transcript reader in stats.js. Only numbers, model IDs and
// tool kinds are kept.
const { commandGroup, isCommit } = require('./groups');
const { price } = require('./prices');
const { day } = require('./journal');

function commandText(item) {
  const parts = [];
  const add = (v) => {
    if (!v) return;
    if (typeof v === 'string') { parts.push(v); return; }
    if (Array.isArray(v)) { for (const x of v) add(x); return; }
    if (typeof v === 'object') {
      if (typeof v.cmd === 'string') parts.push(v.cmd);
      else if (typeof v.command === 'string') parts.push(v.command);
      else if (Array.isArray(v.command)) add(v.command);
    }
  };
  add(item.command);
  add(item.parsed_cmd);
  return parts.join(' ');
}

function failed(item) {
  if (typeof item.exit_code === 'number') return item.exit_code !== 0;
  if (typeof item.exit_code === 'string' && item.exit_code.trim() !== '' && Number.isFinite(Number(item.exit_code))) return Number(item.exit_code) !== 0;
  return Boolean(item.status && !['completed', 'success', 'succeeded'].includes(String(item.status)));
}

function addUsage(t, payload, at) {
  const u = payload.usage;
  if (!u || !Number.isFinite(u.input_tokens)) return;
  if (payload.model) t.model = payload.model;
  const model = t.model;
  const cached = Number.isFinite(u.cached_input_tokens) ? u.cached_input_tokens : 0;
  const write = Number.isFinite(u.cache_write_input_tokens) ? u.cache_write_input_tokens : 0;
  const input = Math.max(0, u.input_tokens - cached);
  const output = Number.isFinite(u.output_tokens) ? u.output_tokens : 0;
  const n = input + output;
  const priced = String(model || '').startsWith('<') ? { cost: 0, saved: 0 }
    : price(model, { input_tokens: input, output_tokens: output, cache_read_input_tokens: cached, cache_creation_input_tokens: write });
  if (priced) { t.cost += priced.cost; t.saved += priced.saved; } else t.unpriced++;
  if (at) {
    const today = day(new Date(at));
    if (today > t.day) { t.day = today; t.dayTokens = 0; }
    if (today === t.day) t.dayTokens += n;
  }
  t.tokens += n;
  t.context = u.input_tokens;
}

function addLines(t, added, removed, at) {
  if (!added && !removed) return;
  const before = Math.floor(t.added / 1000);
  t.added += added;
  t.removed += removed;
  if (Math.floor(t.added / 1000) > before && at) t.linesAt = at;
}

function addItem(t, item, at) {
  if (!item || typeof item !== 'object') return;
  if (item.type === 'CommandExecution') {
    t.commands++;
    const cmd = commandText(item);
    const kind = isCommit(cmd) ? 'commit' : commandGroup(cmd);
    const bad = failed(item);
    if (kind === 'commit') {
      if (!bad) t.commitAt = at;
    } else if (kind === 'test') {
      if (bad) t.fails++;
      else { t.win = { at, rounds: t.fails }; t.fails = 0; }
    }
  } else if (item.type === 'FileChange') {
    let added = 0, removed = 0;
    for (const change of Object.values(item.changes || {})) {
      if (!change || typeof change !== 'object') continue;
      const diff = change.unified_diff || change.unifiedDiff;
      if (typeof diff === 'string') {
        for (const line of diff.split('\n')) {
          if (line.startsWith('+++') || line.startsWith('---')) continue;
          if (line.startsWith('+')) added++;
          else if (line.startsWith('-')) removed++;
        }
      } else if ((change.type === 'add' || change.type === 'create') && typeof change.content === 'string' && change.content) {
        added += change.content.replace(/\n$/, '').split('\n').length;
      }
    }
    addLines(t, added, removed, at);
  }
}

function addCall(t, payload) {
  const name = String(payload.name || '').toLowerCase();
  if (name !== 'update_plan' && !name.endsWith('__update_plan') && !name.endsWith('.update_plan')) return;
  let args = payload.arguments !== undefined ? payload.arguments : payload.input;
  if (typeof args === 'string') { try { args = JSON.parse(args); } catch { return; } }
  const plan = args && (args.plan || args.todos);
  if (!Array.isArray(plan)) return;
  t.tasks = plan.length;
  t.done = {};
  plan.forEach((x, i) => { if (x && ['completed', 'complete'].includes(String(x.status))) t.done[i] = 1; });
}

function addLine(t, o) {
  const p = o.payload || {};
  if (o.type === 'turn_context') {
    if (typeof p.model === 'string' && p.model) t.model = p.model;
  } else if (o.type === 'event_msg') {
    if (p.type === 'thread_settings_applied' && p.thread_settings && typeof p.thread_settings.model === 'string') t.model = p.thread_settings.model;
    else if (p.type === 'task_started' && p.model_context_window) t.window = p.model_context_window;
    else if (p.type === 'token_count' && p.info && p.info.model_context_window) t.window = p.info.model_context_window;
    else if (p.type === 'item_completed') addItem(t, p.item, Date.parse(o.timestamp) || 0);
  } else if (o.type === 'token_usage_record') {
    addUsage(t, p, Date.parse(o.timestamp) || 0);
  } else if (o.type === 'response_item' && (p.type === 'function_call' || p.type === 'custom_tool_call')) {
    addCall(t, p);
  }
}

module.exports = { addLine };
