'use strict';
// Set with /plum:focus. Counts down instead of up.
module.exports = (card, { control, now }) => {
  if (!control || !(control.focusUntil > now) || !card.use('focus')) return;
  card.text = ''; card.suffix = ['please message later']; card.special = true;
  card.timestamps = { start: control.focusFrom || now, end: control.focusUntil };
};
