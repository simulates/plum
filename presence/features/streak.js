'use strict';
module.exports = (card, { journal, show }) => {
  if (!show.streak || !journal) return;
  if (journal.streak > 1) card.hover.push(`Day ${journal.streak} streak`);
  if (journal.level > 1) card.hover.push(`Level ${journal.level}`);
};
