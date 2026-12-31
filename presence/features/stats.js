'use strict';
// Model, tokens, lines and, if switched on, the context meter.
const { modelName, short } = require('../stats');
module.exports = (card, { session, stats, show }) => {
  if (show.stats) {
    const model = modelName(stats.model || session.model);
    if (model) card.line.push(model);
    if (stats.tokens) card.line.push(`${short(stats.tokens)} tokens`);
    if (stats.added || stats.removed) card.line.push(`+${stats.added} \u2212${stats.removed} lines`);
    if (stats.commands) card.hover.push(`${stats.commands} command${stats.commands === 1 ? '' : 's'} run`);
  }
  const window = session.window || stats.window;
  if (show.context && window && stats.context) {
    const pct = Math.min(100, Math.round((stats.context / window) * 100));
    const full = Math.round(pct / 20);
    card.line.push(`${'\u25b0'.repeat(full)}${'\u25b1'.repeat(5 - full)} ${pct}%`);
  }
};
