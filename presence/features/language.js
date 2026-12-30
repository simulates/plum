'use strict';
// Corner badge for the last kind of file touched.
module.exports = (card, { session, show }) => {
  if (show.stats && session.lang) card.badge = { image: `lang-${session.lang.key}`, text: session.lang.name };
};
