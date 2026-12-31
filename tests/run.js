'use strict';
// node tests/run.js
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path');
const { compose } = require('../presence/compose');
const stats = require('../presence/stats');
const g = require('../presence/groups');
const { Journal } = require('../presence/journal');
const app = JSON.parse(fs.readFileSync(path.join(__dirname, '../app.json')));
const { price } = require('../presence/prices');
const now = new Date(2026, 5, 10, 14, 0).getTime();
const card = (s = {}, st = {}, x = {}) => compose({ now, control: {}, journal: { streak: 1, level: 1 }, config: { ...app, addUrl: '', rare: [], ...x.config }, ...x.ctx,
  session: { status: 'edit', start: now - 1000, open: 1, ...s }, stats: { ...stats.empty(), ...st } });
const T = {
  'plain card': () => { const a = card(); assert.equal(a.details, 'Editing code'); assert.equal(a.buttons, undefined); },
  'step count': () => assert.match(card({}, { tasks: 7, done: { a: 1, b: 1 } }).details, /step 3 of 7$/),
  'no steps on a break': () => assert.equal(card({ status: 'idle' }, { tasks: 3 }).details, 'Taking a break'),
  'boss needs two failures': () => { assert.equal(card({}, { fails: 1 }).details, 'Editing code'); assert.match(card({}, { fails: 3 }).details, /bug · round 4/); assert.equal(card({ status: 'idle' }, { fails: 3 }).details, 'Taking a break'); },
  'victory lasts a minute': () => { assert.equal(card({}, { win: { at: now - 5000, rounds: 4 } }).details, 'Bug defeated after 5 rounds'); assert.equal(card({}, { win: { at: now - 5000, rounds: 0 } }).details, 'All tests passed'); assert.equal(card({}, { win: { at: now - 70000, rounds: 4 } }).details, 'Editing code'); },
  'fun off': () => assert.equal(card({}, { fails: 5 }, { config: { show: { fun: false } } }).details, 'Editing code'),
  'needs me': () => assert.equal(card({ status: 'waiting', since: now - 200000 }).details, 'Claude is waiting for me'),
  'focus countdown': () => { const a = card({}, {}, { ctx: { control: { focusFrom: 1, focusUntil: now + 9 } } }); assert.match(a.details, /^Deep work/); assert.equal(a.timestamps.end, now + 9); },
  'context meter': () => assert.match(card({ window: 200000 }, { context: 124000 }, { config: { show: { context: true } } }).state, /▰▰▰▱▱ 62%/),
  'only https buttons, two at most': () => { const c = (addUrl, url) => card({}, {}, { config: { addUrl, link: { label: 'Mine', url } } }).buttons; assert.equal(c('https://a.b', 'https://c.d').length, 2); assert.equal(c('javascript:1', 'http://x.y'), undefined); },
  'project hidden on special cards': () => { assert.match(card({ project: 'app' }).details, /in app/); assert.doesNotMatch(card({ project: 'app' }, { fails: 3 }).details, /in app/); },
  'every picture exists': () => { for (const s of Object.values(app.states)) assert(fs.existsSync(path.join(__dirname, '../art', `${s.image}.png`)), s.image); for (const l of Object.values(g.LANGS)) assert(fs.existsSync(path.join(__dirname, '../art', `lang-${l[0]}.png`)), l[0]); },
  'odd characters removed': () => assert.equal(card({ project: 'a\u202eb\n' }).details, 'Editing code in ab'),
  'long commands stay quick': () => { const t = Date.now(); g.commandGroup('git -a '.repeat(1e5)); g.isCommit('git -a '.repeat(1e5)); assert(Date.now() - t < 500); },
  'no network, shell or eval': () => { const w = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? w(path.join(d, e.name)) : [path.join(d, e.name)])); for (const f of w(path.join(__dirname, '../presence'))) assert.doesNotMatch(fs.readFileSync(f, 'utf8'), /require\('(https?|http2|dgram|dns|tls|vm)'\)|\bfetch\(|\beval\(|new Function|execSync|exec\(['"`]|shell: true/, f); },
  'model names': () => { for (const [a, b] of [['claude-opus-5-6[1m]', 'Opus 5.6'], ['us.anthropic.claude-haiku-4-5-20251001-v1:0', 'Haiku 4.5'], ['claude-3-5-sonnet-20241022', 'Sonnet 3.5'], ['deepseek/deepseek-chat', 'DeepSeek'], ['deepseek/deepseek-v4.1-flash', 'DeepSeek 4.1 Flash'], ['z-ai/glm-5.3-flash', 'GLM 5.3 Flash'], ['deepseek-v3.2', 'DeepSeek 3.2'], ['gpt-5-acme-prod', 'GPT 5'], ['glm-4.6', 'GLM 4.6'], ['acme-secret-model', 'Custom model'], ['/home/me/private.gguf', 'Custom model'], ['<synthetic>', ''], ['', '']]) assert.equal(stats.modelName(a), b); },
  'uncached chats are not recounted': () => {
    const f = path.join(os.tmpdir(), `u${process.pid}.jsonl`);
    const line = (id, u) => `${JSON.stringify({ type: 'assistant', message: { id, model: 'deepseek-chat', usage: u, content: [] } })}\n`;
    fs.writeFileSync(f, line('a', { input_tokens: 50000, output_tokens: 100 }) + line('a', { input_tokens: 50000, output_tokens: 200 }) + line('b', { input_tokens: 51000, output_tokens: 300 }));
    const t = stats.update(stats.empty(), f); fs.rmSync(f);
    assert.equal(t.tokens, 50000 + 200 + 1000 + 300); assert.equal(t.context, 51000);
  },
  'version order': () => { const { newer } = require('../presence/version'); assert(newer('1.10.0', '1.9.9')); assert(!newer('1.7.0', '1.7.0')); assert(!newer(undefined, '1.0.0')); },
  'languages': () => { assert.equal(g.language('/a/b.TSX').name, 'TypeScript'); assert.equal(g.language('x.constructor'), null); assert.equal(g.language(), null); },
  'streaks': () => { const f = path.join(os.tmpdir(), `j${process.pid}.json`); let d = new Date(2026, 0, 30, 23, 59, 58); const j = new Journal(f, () => d); j.tick(true); d = new Date(2026, 0, 31, 0, 0, 1); j.tick(true); assert.equal(j.view().streak, 2); d = new Date(2026, 1, 1, 9); j.tick(true); assert.equal(j.view().streak, 3); d = new Date(2026, 1, 3, 9); j.tick(true); assert.equal(j.view().streak, 1); assert(j.data.minutes < 0.1); fs.rmSync(f); },
  'transcript': () => {
    const f = path.join(os.tmpdir(), `t${process.pid}.jsonl`); const L = []; let n = 0;
    const run = (cmd, bad) => { const id = `u${++n}`; L.push({ type: 'assistant', timestamp: '2026-01-01T00:00:00Z', message: { id, content: [{ type: 'tool_use', id, name: 'Bash', input: { command: cmd } }] } }, { type: 'user', timestamp: '2026-01-01T00:00:05Z', message: { content: [{ type: 'tool_result', tool_use_id: id, is_error: bad }] } }); };
    const tool = (name, input) => L.push({ type: 'assistant', message: { id: `v${++n}`, content: [{ type: 'tool_use', id: `v${n}`, name, input }] } });
    run('npm test', true); run('npm test', true); run('git commit -m "x"', false); tool('TaskCreate', {}); tool('TaskCreate', {}); tool('TaskUpdate', { taskId: '1', status: 'completed' });
    fs.writeFileSync(f, L.map((x) => `${JSON.stringify(x)}\n`).join(''));
    const t = stats.update(stats.empty(), f);
    assert.equal(t.fails, 2); assert(t.commitAt > 0); assert.equal(t.tasks, 2); assert.equal(Object.keys(t.done).length, 1); assert.equal(t.commands, 3);
    L.length = 0; run('npm test', false); fs.appendFileSync(f, L.map((x) => `${JSON.stringify(x)}\n`).join('')); stats.update(t, f);
    assert.equal(t.fails, 0); assert.equal(t.win.rounds, 2); fs.rmSync(f);
  },
  'prices': () => {
    const M = 1e6, all = { input_tokens: M, output_tokens: M, cache_read_input_tokens: M, cache_creation_input_tokens: 2 * M, cache_creation: { ephemeral_5m_input_tokens: M, ephemeral_1h_input_tokens: M } };
    const near = (a, b) => assert(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);
    near(price('claude-opus-5-6', all).cost, 4 + 20 + 0.2 + 5 + 8);
    near(price('claude-opus-5-6[1m]', all).cost, 37.2);
    near(price('claude-haiku-4-5-20251001', { input_tokens: M, output_tokens: M }).cost, 6);
    near(price('claude-opus-5-6', { ...all, speed: 'fast' }).cost, 74.4);
    near(price('claude-opus-5-6', { ...all, inference_geo: 'us' }).cost, 37.2 * 1.1);
    near(price('claude-opus-5-6', { input_tokens: 0, output_tokens: 0, server_tool_use: { web_search_requests: 3 } }).cost, 0.03);
    near(price('claude-haiku-5-5', { input_tokens: 1000, cache_read_input_tokens: 99000, output_tokens: 1000 }).cost, (0.1 * 1000 + 0.01 * 99000 + 0.5 * 1000) / M);
    near(price('claude-haiku-5-5', { input_tokens: 1001, cache_read_input_tokens: 99000, output_tokens: 1000 }).cost, (0.5 * 1001 + 0.05 * 99000 + 2.5 * 1000) / M);
    // Saved: reads at the cheap rate, less the extra paid to write the cache.
    near(price('claude-opus-5-6', all).saved, (4 - 0.2) - (5 - 4) - (8 - 4));
  },
  'unknown prices are never guessed': () => {
    const u = { input_tokens: 10, output_tokens: 10 };
    for (const id of ['deepseek-chat', 'claude-opus-9', 'claude-opus-5-7', 'claude-opus-5-6-acme', 'my-claude-opus-5-6', 'us.anthropic.claude-opus-5-6-v1:0', 'constructor', '', undefined]) assert.equal(price(id, u), null, String(id));
    for (const x of [{ speed: 'warp' }, { inference_geo: 'mars' }, { service_tier: 'batch' }, { cache_creation_input_tokens: 5 }, { iterations: [{ type: 'compaction' }] }, { fallback_credit: {} }, { input_tokens: 'x' }]) assert.equal(price('claude-opus-5-6', { ...u, ...x }), null, JSON.stringify(x));
    assert.equal(price('claude-haiku-4-5', { ...u, speed: 'fast' }), null);
  },
  'session value': () => {
    const f = path.join(os.tmpdir(), `v${process.pid}.jsonl`);
    const line = (id, model, u) => `${JSON.stringify({ type: 'assistant', timestamp: '2026-06-10T12:00:00Z', message: { id, model, usage: u, content: [] } })}\n`;
    const u = { input_tokens: 1e6, output_tokens: 1e6, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 };
    fs.writeFileSync(f, line('a', 'claude-opus-5-6', { ...u, output_tokens: 5 }) + line('a', 'claude-opus-5-6', u) + line('a', 'claude-opus-5-6', u) + line('s', '<synthetic>', { input_tokens: 0, output_tokens: 0 }) + line('b', 'claude-sonnet-5-6', u));
    const t = stats.update(stats.empty(), f);
    assert(Math.abs(t.cost - 36) < 1e-9); assert.equal(t.unpriced, 0);
    fs.appendFileSync(f, line('c', 'acme-model', u) + line('c', 'acme-model', u)); stats.update(t, f);
    assert.equal(t.unpriced, 1); fs.rmSync(f);
  },
  'extra stat': () => {
    const x = (extra, st, journal, show) => card({}, { tokens: 1000, ...st }, { config: { extra, show }, ctx: { journal: { streak: 1, level: 1, ...journal } } }).state;
    const money = { cost: 4.2, saved: 1234.5, unpriced: 0 }, days = { today: 310000, biggest: 1200000 };
    assert.equal(x('off', money, days), '1.0K tokens'); assert.equal(x(undefined, money, days), '1.0K tokens');
    assert.equal(x('value', money), '1.0K tokens \u00b7 \u2248 $4.20 API value');
    assert.equal(x('saved', money), '1.0K tokens \u00b7 \u2248 $1,235 saved by caching');
    assert.equal(x('today', money, days), '1.0K tokens \u00b7 310K tokens today');
    assert.equal(x('biggest', money, days), '1.0K tokens \u00b7 Biggest session 1.2M tokens');
    for (const k of ['value', 'saved']) { assert.equal(x(k, { ...money, unpriced: 1 }), '1.0K tokens'); assert.equal(x(k, { cost: 0.004, saved: -2 }), '1.0K tokens'); }
    assert.equal(x('constructor', money, days), '1.0K tokens');
    assert.equal(x('value', money, days, { stats: false }), undefined);
  },
  'today and biggest': () => {
    const f = path.join(os.tmpdir(), `d${process.pid}.json`); let d = new Date(2026, 0, 30, 12);
    const secret = '/home/me/secret-project/abc.jsonl', j = new Journal(f, () => d);
    j.record(secret, { day: '2026-01-30', dayTokens: 100, tokens: 500 }); j.record(secret, { day: '2026-01-30', dayTokens: 150, tokens: 550 }); j.record('/b', { day: '2026-01-30', dayTokens: 20, tokens: 20 }); j.record('/old', { day: '2026-01-29', dayTokens: 900, tokens: 900 });
    assert.equal(j.view().today, 170); assert.equal(j.view().biggest, 900);
    j.save(); assert.doesNotMatch(fs.readFileSync(f, 'utf8'), /secret|jsonl|home/);
    const again = new Journal(f, () => d); again.record(secret, { day: '2026-01-30', dayTokens: 160, tokens: 560 }); assert.equal(again.view().today, 180);
    d = new Date(2026, 0, 31, 0, 1); assert.equal(again.view().today, 0); again.record('/b', { day: '2026-01-31', dayTokens: 7, tokens: 27 }); assert.equal(again.view().today, 7);
    fs.rmSync(f);
  },
  'tokens by day': () => {
    const f = path.join(os.tmpdir(), `e${process.pid}.jsonl`);
    const line = (id, at, out) => `${JSON.stringify({ type: 'assistant', timestamp: at.toISOString(), message: { id, model: 'claude-opus-5-6', usage: { input_tokens: 0, cache_read_input_tokens: 1, output_tokens: out }, content: [] } })}\n`;
    const late = new Date(2026, 0, 30, 23, 59), early = new Date(2026, 0, 31, 0, 1);
    fs.writeFileSync(f, line('a', late, 100) + line('b', late, 10) + line('b', early, 15) + line('c', early, 30));
    const t = stats.update(stats.empty(), f); assert.equal(t.tokens, 145); assert.equal(t.day, '2026-01-31'); assert.equal(t.dayTokens, 35); fs.rmSync(f);
  },
  'codex transcript': () => {
    const f = path.join(os.tmpdir(), `c${process.pid}.jsonl`);
    const at = new Date(2026, 5, 10, 12, 0, 0).toISOString();
    const L = [
      { timestamp: at, type: 'session_meta', payload: { session_id: 's', cwd: '/x' } },
      { timestamp: at, type: 'turn_context', payload: { model: 'gpt-6.3-astra' } },
      { timestamp: at, type: 'token_usage_record', payload: { model: 'gpt-6.3-astra', response_id: 'r1', usage: { input_tokens: 1000, cached_input_tokens: 400, output_tokens: 50 } } },
      { timestamp: at, type: 'token_usage_record', payload: { model: 'gpt-6.3-astra', response_id: 'r2', usage: { input_tokens: 1200, cached_input_tokens: 1000, output_tokens: 80 } } },
      { timestamp: at, type: 'event_msg', payload: { type: 'task_started', model_context_window: 200000 } },
      { timestamp: at, type: 'event_msg', payload: { type: 'item_completed', item: { type: 'CommandExecution', command: ['bash', '-lc', 'npm test'], exit_code: 1, status: 'failed' } } },
      { timestamp: at, type: 'event_msg', payload: { type: 'item_completed', item: { type: 'CommandExecution', command: ['npm', 'test'], exit_code: 1, status: 'failed' } } },
      { timestamp: at, type: 'event_msg', payload: { type: 'item_completed', item: { type: 'CommandExecution', command: 'npm test', exit_code: 0, status: 'completed' } } },
      { timestamp: at, type: 'event_msg', payload: { type: 'item_completed', item: { type: 'CommandExecution', command: 'git commit -m x', exit_code: 0, status: 'completed' } } },
      { timestamp: at, type: 'event_msg', payload: { type: 'item_completed', item: { type: 'FileChange', changes: { a: { type: 'update', unified_diff: '@@ -1 +1,2 @@\n-old\n+new\n+more\n' } } } } },
      { timestamp: at, type: 'response_item', payload: { type: 'function_call', name: 'update_plan', arguments: JSON.stringify({ plan: [{ status: 'completed' }, { status: 'in_progress' }] }) } },
    ];
    fs.writeFileSync(f, L.map((x) => `${JSON.stringify(x)}\n`).join(''));
    const t = stats.update(stats.empty(), f);
    assert.equal(stats.modelName(t.model), 'GPT 6.3');
    assert.equal(t.window, 200000); assert.equal(t.context, 1200);
    assert.equal(t.tokens, 800 + 130); assert.equal(t.day, '2026-06-10'); assert.equal(t.dayTokens, 930);
    assert.equal(t.commands, 4); assert.equal(t.fails, 0); assert.equal(t.win.rounds, 2); assert(t.commitAt > 0);
    assert.equal(t.added, 2); assert.equal(t.removed, 1); assert.equal(t.tasks, 2); assert.equal(Object.keys(t.done).length, 1);
    assert.equal(t.unpriced, 2); assert.equal(t.cost, 0);
    const again = stats.update(t, f); assert.equal(again.tokens, 930);
    fs.rmSync(f);
  },
  'opencode records': () => {
    const f = path.join(os.tmpdir(), `o${process.pid}.jsonl`);
    const at = new Date(2026, 5, 10, 12, 0, 0).getTime();
    const L = [
      { type: 'plum', event: 'usage', at, model: 'deepseek/deepseek-v4.1-flash', window: 128000, input: 100, output: 10, reasoning: 5, read: 50, write: 0 },
      { type: 'plum', event: 'usage', at, model: 'deepseek/deepseek-v4.1-flash', window: 128000, input: 300, output: 40, reasoning: 10, read: 80, write: 20 },
      { type: 'plum', event: 'usage', at, model: 'deepseek/deepseek-v4.1-flash', window: 128000, input: 100, output: 20, reasoning: 0, read: 0, write: 0 },
      { type: 'plum', event: 'use', at, id: 'u1', kind: 'test' },
      { type: 'plum', event: 'result', at, id: 'u1', error: true },
      { type: 'plum', event: 'use', at, id: 'u2', kind: 'test' },
      { type: 'plum', event: 'result', at, id: 'u2', error: false },
      { type: 'plum', event: 'use', at, id: 'u3', kind: 'commit' },
      { type: 'plum', event: 'result', at, id: 'u3', error: false },
      { type: 'plum', event: 'lines', at, added: 1200, removed: 5 },
      { type: 'plum', event: 'tasks', at, tasks: 3, done: 2 },
    ];
    fs.writeFileSync(f, L.map((x) => `${JSON.stringify(x)}\n`).join(''));
    const t = stats.update(stats.empty(), f);
    assert.equal(stats.modelName(t.model), 'DeepSeek 4.1 Flash');
    assert.equal(t.tokens, 115 + 255 + 120); assert.equal(t.context, 100); assert.equal(t.window, 128000);
    assert.equal(t.commands, 3); assert.equal(t.fails, 0); assert.equal(t.win.rounds, 1); assert(t.commitAt > 0);
    assert.equal(t.added, 1200); assert.equal(t.removed, 5); assert(t.linesAt > 0);
    assert.equal(t.tasks, 3); assert.equal(Object.keys(t.done).length, 2); assert.equal(t.unpriced, 3);
    // Context follows the latest step, not the session-wide cumulative cache reads.
    const g = path.join(os.tmpdir(), `o2${process.pid}.jsonl`);
    const u = (input, read) => `${JSON.stringify({ type: 'plum', event: 'usage', at, input, output: 1, reasoning: 0, read, write: 0 })}\n`;
    fs.writeFileSync(g, u(100, 50) + u(150, 4000));
    const t2 = stats.update(stats.empty(), g); assert.equal(t2.context, 50 + 3950); fs.rmSync(g);
    fs.rmSync(f);
  },
  'agent labels and hover': () => {
    const wait = { status: 'waiting', since: now - 200000 };
    const claude = card(wait), codex = card({ ...wait, agent: 'codex' }), oc = card({ ...wait, agent: 'opencode' });
    assert.equal(claude.details, 'Claude is waiting for me'); assert.equal(claude.assets.large_text, 'Using Claude Code');
    assert.equal(codex.details, 'Codex is waiting for me'); assert.equal(codex.assets.large_text, 'Using Codex');
    assert.equal(oc.details, 'OpenCode is waiting for me'); assert.equal(oc.assets.large_text, 'Using OpenCode');
  },
  'hook record': () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'plum-hook-'));
    const hook = require('../presence/hook');
    const env = { PLUM_DATA_DIR: dir };
    const t = Date.now() / 1000;
    fs.writeFileSync(path.join(dir, 'daemon.lock'), 'x'); fs.utimesSync(path.join(dir, 'daemon.lock'), t, t);
    const transcript = path.join(dir, 'opencode-note.jsonl');
    hook.record({ hook_event_name: 'PreToolUse', session_id: 's1', cwd: '/x/app', tool_name: 'Bash', tool_input: { command: 'npm test' } }, env, { agent: 'opencode', pid: process.pid, transcript, daemon: false });
    let note = JSON.parse(fs.readFileSync(path.join(dir, 'sessions', 's1.json')));
    assert.equal(note.agent, 'opencode'); assert.equal(note.status, 'test'); assert.equal(note.ownTranscript, true); assert.equal(note.pidStable, true);
    let config = JSON.parse(fs.readFileSync(path.join(dir, 'config.json')));
    assert.equal(config.show.fun, true); assert.equal(config.show.project, false); assert.equal(config.extra, 'off');
    config.extra = 'value'; fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify(config));
    hook.record({ hook_event_name: 'PreToolUse', session_id: 's2', tool_name: 'apply_patch', tool_input: { command: '*** Update File: src/a.ts\n@@\n+x\n*** End Patch' }, model: 'gpt-6.3-astra' }, env, { agent: 'codex', daemon: false });
    note = JSON.parse(fs.readFileSync(path.join(dir, 'sessions', 's2.json')));
    assert.equal(note.agent, 'codex'); assert.equal(note.status, 'edit'); assert.equal(note.lang.name, 'TypeScript');
    config = JSON.parse(fs.readFileSync(path.join(dir, 'config.json')));
    assert.equal(config.extra, 'value');
    hook.record({ hook_event_name: 'SessionEnd', session_id: 's1' }, env, { agent: 'opencode', daemon: false });
    assert(!fs.existsSync(path.join(dir, 'sessions', 's1.json')));
    hook.record({ hook_event_name: 'SessionEnd', session_id: 's2' }, env, { agent: 'codex', daemon: false });
    const claudeEnv = { PLUM_DATA_DIR: dir, CLAUDE_PLUGIN_OPTION_SHOW_FUN: 'false', CLAUDE_PLUGIN_OPTION_EXTRA_STAT: 'saved' };
    hook.record({ hook_event_name: 'UserPromptSubmit', session_id: 's3' }, claudeEnv, { daemon: false });
    config = JSON.parse(fs.readFileSync(path.join(dir, 'config.json')));
    assert.equal(config.show.fun, false); assert.equal(config.extra, 'saved');
    fs.rmSync(dir, { recursive: true, force: true });
  },
  'clients': () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), 'plum-cli-'));
    const c = require('../presence/clients');
    const file = c.writeClient(d, 'test-token', ['ses_a', 'ses_b']);
    assert(c.openSessions(d).has('ses_a')); assert(c.openSessions(d).has('ses_b'));
    fs.writeFileSync(path.join(c.clientsDir(d), 'tui-dead.json'), JSON.stringify({ pid: 2147483647, sessions: ['ses_dead'] }));
    assert(!c.openSessions(d).has('ses_dead'));
    assert(!fs.existsSync(path.join(c.clientsDir(d), 'tui-dead.json')));
    c.removeClientFile(file); assert.equal(c.openSessions(d).size, 0);
    fs.rmSync(d, { recursive: true, force: true });
  },
  'opencode tui marker': async () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), 'plum-tui-'));
    const old = process.env.PLUM_DATA_DIR; process.env.PLUM_DATA_DIR = d;
    const { pathToFileURL } = require('url');
    const mod = await import(`${pathToFileURL(path.join(__dirname, '../opencode/tui.js')).href}?t=${Date.now()}`);
    const context = { ui: { router: { current: () => ({ type: 'session', sessionID: 'ses_tui' }) }, tabs: { enabled: () => false, list: () => [] } } };
    const cleanup = mod.default.setup(context);
    const clients = require('../presence/clients');
    assert(clients.openSessions(d).has('ses_tui'));
    await cleanup();
    assert.equal(clients.openSessions(d).size, 0);
    if (old === undefined) delete process.env.PLUM_DATA_DIR; else process.env.PLUM_DATA_DIR = old;
    fs.rmSync(d, { recursive: true, force: true });
  },
  'opencode plugin': async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'plum-oc-'));
    const proj = fs.mkdtempSync(path.join(os.tmpdir(), 'plum-proj-'));
    const t = Date.now() / 1000;
    fs.writeFileSync(path.join(dir, 'daemon.lock'), 'x'); fs.utimesSync(path.join(dir, 'daemon.lock'), t, t);
    const old = process.env.PLUM_DATA_DIR; process.env.PLUM_DATA_DIR = dir;
    const queue = []; let wake = null;
    const push = (event) => { queue.push(event); if (wake) { wake(); wake = null; } };
    const mock = {
      location: { directory: proj }, options: {},
      model: { list: async () => ({ data: [{ id: 'deepseek/deepseek-v4.1-flash', providerID: 'openscale', limit: { context: 128000 } }] }) },
      session: {
        hooks: {},
        async hook(name, cb) { this.hooks[name] = cb; return { dispose() {} }; },
        async get({ sessionID }) { return { id: sessionID, location: { directory: proj }, model: { id: 'deepseek/deepseek-v4.1-flash', providerID: 'openscale' } }; },
      },
      tool: {
        hooks: {},
        async hook(name, cb) { this.hooks[name] = cb; return { dispose() {} }; },
      },
      event: { subscribe: ({ signal }) => ({ async *[Symbol.asyncIterator]() {
        while (!signal.aborted) {
          if (queue.length) { yield queue.shift(); continue; }
          await new Promise((r) => { wake = r; });
        }
      } }) },
    };
    const { pathToFileURL } = require('url');
    const mod = await import(`${pathToFileURL(path.join(__dirname, '../opencode/index.js')).href}?t=${Date.now()}`);
    const cleanup = await mod.default.setup(mock);
    const tick = () => new Promise((r) => setTimeout(r, 15));
    await tick();
    push({ type: 'session.created', created: Date.now(), location: { directory: proj }, data: { sessionID: 'ses_main', location: { directory: proj }, model: { id: 'deepseek/deepseek-v4.1-flash', providerID: 'openscale' } } });
    await tick();
    await mock.session.hooks.prompt({ sessionID: 'ses_main' });
    for (const [id, error] of [['c1', true], ['c2', true], ['c3', false]]) {
      await mock.tool.hooks['execute.before']({ tool: 'shell', input: { command: 'npm test' }, sessionID: 'ses_main', id, messageID: 'm' });
      await mock.tool.hooks['execute.after']({ tool: 'shell', input: { command: 'npm test' }, sessionID: 'ses_main', id, messageID: 'm', status: 'completed', result: { metadata: { exit: error ? 1 : 0 } } });
    }
    push({ type: 'session.usage.updated', created: Date.now(), location: { directory: proj }, data: { sessionID: 'ses_main', tokens: { input: 300, output: 40, reasoning: 10, cache: { read: 80, write: 0 } }, cost: 0 } });
    await tick();
    let note = JSON.parse(fs.readFileSync(path.join(dir, 'sessions', 'ses_main.json')));
    assert.equal(note.agent, 'opencode'); assert.equal(note.model, 'deepseek/deepseek-v4.1-flash');
    const statsFile = note.transcript;
    let totals = stats.update(stats.empty(), statsFile);
    assert.equal(totals.commands, 3); assert.equal(totals.tokens, 350); assert.equal(totals.win.rounds, 2);
    assert.equal(totals.fails, 0); assert.equal(totals.context, 380); assert.equal(totals.window, 128000);
    push({ type: 'session.idle', created: Date.now(), location: { directory: proj }, data: { sessionID: 'ses_main' } });
    await tick();
    note = JSON.parse(fs.readFileSync(path.join(dir, 'sessions', 'ses_main.json')));
    assert.equal(note.status, 'idle');
    push({ type: 'session.created', created: Date.now(), location: { directory: proj }, data: { sessionID: 'ses_sub', parentID: 'ses_main', location: { directory: proj } } });
    await tick();
    assert(!fs.existsSync(path.join(dir, 'sessions', 'ses_sub.json')));
    push({ type: 'session.deleted', created: Date.now(), location: { directory: proj }, data: { sessionID: 'ses_main' } });
    await tick();
    assert(!fs.existsSync(path.join(dir, 'sessions', 'ses_main.json')));
    assert(!fs.existsSync(statsFile));
    await cleanup();
    if (old === undefined) delete process.env.PLUM_DATA_DIR; else process.env.PLUM_DATA_DIR = old;
    fs.rmSync(dir, { recursive: true, force: true }); fs.rmSync(proj, { recursive: true, force: true });
  },
  'hook edge cases': async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'plum-edge-'));
    const hook = require('../presence/hook');
    const read = (f) => JSON.parse(fs.readFileSync(path.join(dir, f)));
    const env = { PLUM_DATA_DIR: dir }, on = { ...env, CLAUDE_PLUGIN_OPTION_SHOW_PROJECT: 'true', CLAUDE_PROJECT_DIR: '/x/app' };
    const send = (id, event, e, opts) => { hook.record({ session_id: id, cwd: '/x/other', ...event }, e, { daemon: false, ...opts }); return read(`sessions/${id}.json`); };
    const prompt = { hook_event_name: 'UserPromptSubmit' };
    // The project folder is shown, not whichever folder the session moved into.
    assert.equal(send('a', prompt, on).project, 'app');
    // Another agent does not take its folder from Claude Code's variables.
    assert.equal(send('b', prompt, on, { agent: 'codex' }).project, 'other');
    // Settings that are gone go back to the defaults.
    assert.equal(send('a', prompt, env).project, ''); assert.equal(read('config.json').show.project, false);
    // OpenCode's own options stay with OpenCode.
    const own = send('c', prompt, env, { agent: 'opencode', pid: process.pid, options: { showProject: true, showStats: false, extraStat: 'value' } });
    assert.equal(own.project, 'other'); assert.equal(own.settings.show.stats, false); assert.equal(own.settings.extra, 'value');
    assert.equal(read('config.json').show.project, false); assert.equal(read('config.json').show.stats, true); assert.equal(read('config.json').extra, 'off');
    assert.equal(send('d', prompt, env, { agent: 'codex' }).project, '');
    assert.match(card({}, { tokens: 5000 }).state, /5\.0K/); assert.doesNotMatch(card({ settings: own.settings }, { tokens: 5000 }).state || '', /5\.0K/);
    // Nothing follows a compaction the user asked for, so it ends as idle.
    assert.equal(send('a', { hook_event_name: 'SessionStart', source: 'compact' }, env).status, 'idle');
    assert.equal(send('d', { hook_event_name: 'PostCompact', trigger: 'manual' }, env, { agent: 'codex' }).status, 'idle');
    assert.equal(send('d', { hook_event_name: 'PostCompact', trigger: 'auto' }, env, { agent: 'codex' }).status, 'think');
    // A missing Node.js must not take down the program Plum runs inside.
    let crash = null; const caught = (e) => { crash = e; };
    process.once('uncaughtException', caught);
    send('e', prompt, env, { agent: 'opencode', pid: process.pid, daemon: true, node: 'plum-no-such-program' });
    await new Promise((r) => setTimeout(r, 300));
    process.removeListener('uncaughtException', caught);
    fs.rmSync(dir, { recursive: true, force: true });
    assert.equal(crash, null);
  },
};
(async () => {
  let bad = 0;
  for (const [k, f] of Object.entries(T)) { try { await f(); console.log('ok  ', k); } catch (e) { bad++; console.log('FAIL', k, e.message); } }
  process.exit(bad ? 1 : 0);
})();
