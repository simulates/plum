'use strict';
// What a reply would cost at Anthropic's public API prices, in US dollars.
// Checked 2026-12-30 against https://platform.claude.com/docs/en/about-claude/pricing
// Anything not listed here has no price. Never guess one.
//
// Per million tokens: input, 5 minute cache write, 1 hour cache write, cache read, output.
const PRICES = {
  'fable-5-2': [8, 10, 16, 0.2, 40], 'mythos-5-2': [8, 10, 16, 0.2, 40],
  'fable-5-1': [10, 12.5, 20, 0.25, 50], 'mythos-5-1': [10, 12.5, 20, 0.25, 50],
  'fable-5': [10, 12.5, 20, 1, 50], 'mythos-5': [10, 12.5, 20, 1, 50],
  'opus-5-6': [4, 5, 8, 0.2, 20], 'opus-5-5': [4, 5, 8, 0.2, 20],
  'opus-5': [5, 6.25, 10, 0.5, 25], 'opus-4-8': [5, 6.25, 10, 0.5, 25],
  'opus-4-7': [5, 6.25, 10, 0.5, 25], 'opus-4-6': [5, 6.25, 10, 0.5, 25],
  'opus-4-5': [5, 6.25, 10, 0.5, 25],
  'opus-4-1': [15, 18.75, 30, 1.5, 75], 'opus-4': [15, 18.75, 30, 1.5, 75],
  'sonnet-5-6': [2, 2.5, 4, 0.1, 10], 'sonnet-5-5': [2, 2.5, 4, 0.1, 10],
  'sonnet-5': [2, 2.5, 4, 0.2, 10], 'sonnet-4-6': [3, 3.75, 6, 0.3, 15],
  'sonnet-4-5': [3, 3.75, 6, 0.3, 15], 'sonnet-4': [3, 3.75, 6, 0.3, 15],
  'haiku-5-5': [0.1, 0.125, 0.2, 0.01, 0.5], 'haiku-4-5': [1, 1.25, 2, 0.1, 5],
};
// Longer prompts cost more on these: [prompt tokens, prices above that].
const LONG = { 'haiku-5-5': [100000, [0.5, 0.625, 1, 0.05, 2.5]] };
// Fast mode doubles every token price on these models.
const FAST = { 'fable-5-2': 2, 'mythos-5-2': 2, 'opus-5-6': 2, 'opus-5-5': 2, 'opus-5': 2 };
const US_ONLY = 1.1;
const WEB_SEARCH = 10 / 1000;

const pick = (table, key) => (Object.hasOwn(table, key) ? table[key] : null);
const oneOf = (value, list) => value === undefined || value === null || list.includes(value);

// Returns { cost, saved } or null when any part of the price is not known.
function price(id, u) {
  const m = /^claude-([a-z]+(?:-\d{1,2}){1,2})(?:-\d{8})?(?:\[1m\])?$/.exec(String(id || ''));
  let p = m && pick(PRICES, m[1]);
  if (!p || !u) return null;
  if (!oneOf(u.service_tier, ['standard']) || !oneOf(u.speed, ['standard', 'fast']) || !oneOf(u.inference_geo, ['', 'global', 'not_available', 'us'])) return null;
  if (!oneOf(u.fallback_credit, [])) return null;
  // Extra passes, such as compaction, are billed but left out of the totals.
  if (Array.isArray(u.iterations) && u.iterations.some((x) => !x || x.type !== 'message')) return null;

  const split = u.cache_creation || {};
  const n = [u.input_tokens, split.ephemeral_5m_input_tokens, split.ephemeral_1h_input_tokens, u.cache_read_input_tokens, u.output_tokens].map((x) => x ?? 0);
  const searches = (u.server_tool_use && u.server_tool_use.web_search_requests) || 0;
  if (![...n, searches].every((x) => Number.isFinite(x) && x >= 0)) return null;
  if (n[1] + n[2] !== (u.cache_creation_input_tokens || 0)) return null; // cache length unknown

  const long = pick(LONG, m[1]);
  if (long && n[0] + n[1] + n[2] + n[3] > long[0]) p = long[1];
  let rate = 1;
  if (u.speed === 'fast') { rate = pick(FAST, m[1]); if (!rate) return null; }
  if (u.inference_geo === 'us') rate *= US_ONLY;
  rate /= 1e6;
  return {
    cost: n.reduce((sum, x, i) => sum + x * p[i], 0) * rate + searches * WEB_SEARCH,
    // Against sending the same text with no cache, after paying to write it.
    saved: (n[3] * (p[0] - p[3]) - n[1] * (p[1] - p[0]) - n[2] * (p[2] - p[0])) * rate,
  };
}
module.exports = { price };
