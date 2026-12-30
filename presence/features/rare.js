'use strict';
// About one minute in 500 shows an odd line instead of the usual one.
function roll(seed) {
  let h = 2166136261;
  for (const c of String(seed)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  h ^= h >>> 15; h = Math.imul(h, 2246822507); h ^= h >>> 13;
  return h >>> 0;
}
module.exports = (card, { session, config, show, now }) => {
  const lines = config.rare || [];
  if (!show.fun || card.special || !lines.length || ['idle', 'waiting'].includes(session.status)) return;
  const n = roll(`${session.start}:${Math.floor(now / 60000)}`);
  if (n % 500 === 0) { card.text = lines[Math.floor(n / 500) % lines.length]; card.special = true; }
};
module.exports.roll = roll;
