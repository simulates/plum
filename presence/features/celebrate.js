'use strict';
// One minute of glory after a win, newest first.
const FRESH = 60000;
module.exports = (card, { stats, show, now }) => {
  if (!show.fun) return;
  const recent = [
    ['victory', stats.win ? stats.win.at : 0],
    ['shipped', stats.commitAt],
    ['lines', stats.linesAt],
  ].filter(([, at]) => at && now - at < FRESH).sort((a, b) => b[1] - a[1])[0];
  if (!recent || !card.use(recent[0])) return;
  card.special = true;
  card.suffix = [];
  if (recent[0] === 'victory' && stats.win.rounds >= 2) card.text = `Bug defeated after ${stats.win.rounds + 1} rounds`;
};
