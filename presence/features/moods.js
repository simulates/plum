'use strict';
// A short aside in the caption, depending on the time and situation.
module.exports = (card, { session, show, now }) => {
  if (session.open > 1) card.hover.push(`${session.open} sessions open`);
  if (!show.fun) return;
  const hour = new Date(now).getHours();
  if (hour >= 1 && hour < 5) card.hover.push('Burning the midnight oil');
  else if (now - session.start > 3600000 && !['idle', 'waiting'].includes(session.status)) card.hover.push('In the zone');
};
