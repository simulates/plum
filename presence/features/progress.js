'use strict';
// "Step 3 of 7", from Claude's own task list.
module.exports = (card, { session, stats, show }) => {
  const done = Object.keys(stats.done).length;
  if (show.stats && !card.special && !['idle', 'waiting'].includes(session.status) && stats.tasks > 1 && done < stats.tasks) card.suffix.push(`step ${done + 1} of ${stats.tasks}`);
};
