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
  'model names': () => { for (const [a, b] of [['claude-opus-5-6[1m]', 'Opus 5.6'], ['us.anthropic.claude-haiku-4-5-20251001-v1:0', 'Haiku 4.5'], ['claude-3-5-sonnet-20241022', 'Sonnet 3.5'], ['deepseek/deepseek-chat', 'DeepSeek'], ['deepseek-v3.2', 'DeepSeek 3.2'], ['gpt-5-acme-prod', 'GPT 5'], ['glm-4.6', 'GLM 4.6'], ['acme-secret-model', 'Custom model'], ['/home/me/private.gguf', 'Custom model'], ['<synthetic>', ''], ['', '']]) assert.equal(stats.modelName(a), b); },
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
};
let bad = 0;
for (const [k, f] of Object.entries(T)) { try { f(); console.log('ok  ', k); } catch (e) { bad++; console.log('FAIL', k, e.message); } }
process.exit(bad ? 1 : 0);
