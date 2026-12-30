'use strict';
// Tests keep failing: the bug becomes a boss. Resting states are left alone.
module.exports = (card, { session, stats, show }) => {
  if (!show.fun || stats.fails < 2 || ['idle', 'waiting'].includes(session.status)) return;
  if (card.use('boss')) { card.special = true; card.suffix.push(`round ${stats.fails + 1}`); }
};
