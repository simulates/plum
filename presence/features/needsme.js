'use strict';
// Claude has been waiting on you for two minutes or more.
module.exports = (card, { session, now }) => {
  if (session.status === 'waiting' && now - (session.since || now) > 120000) card.use('needsme');
};
