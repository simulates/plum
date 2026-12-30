'use strict';
// One extra stat at the end of the line, chosen in settings. Off by default.
const { short } = require('../stats');
const money = (n) => `\u2248 $${n.toLocaleString('en-US', n < 1000 ? { minimumFractionDigits: 2, maximumFractionDigits: 2 } : { maximumFractionDigits: 0 })}`;
// A part-total would mislead, so one reply without a price hides the amount.
const dollars = (n, stats) => (!stats.unpriced && n >= 0.01 ? money(n) : '');
module.exports = (card, { config, stats, journal, show }) => {
  if (!show.stats) return;
  const j = journal || {};
  let text = '';
  switch (config.extra) {
    case 'value': text = dollars(stats.cost, stats); if (text) text += ' API value'; break;
    case 'saved': text = dollars(stats.saved, stats); if (text) text += ' saved by caching'; break;
    case 'today': if (j.today) text = `${short(j.today)} tokens today`; break;
    case 'biggest': if (j.biggest) text = `Biggest session ${short(j.biggest)} tokens`; break;
    default:
  }
  if (text) card.line.push(text);
};
