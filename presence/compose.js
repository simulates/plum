'use strict';
// Builds the Discord card. Each feature may change it, in this order; later
// features win. To add one, create a file in features/ and list it here.
const TYPES = { playing: 0, listening: 2, watching: 3, competing: 5 };
const FEATURES = ['needsme', 'boss', 'celebrate', 'rare', 'stats', 'extra', 'language', 'progress', 'moods', 'streak', 'focus', 'buttons']
  .map((name) => require(`./features/${name}`));

function compose(given) {
  const { session } = given;
  const config = { ...given.config, ...session.settings };
  const ctx = { ...given, config };
  const states = config.states || {};
  const agent = session.agent && config.agents && config.agents[session.agent];
  const card = {
    look: states[session.status] || states.tool || {},
    use(name) { if (states[name]) this.look = states[name]; return Boolean(states[name]); },
    text: '', suffix: [], line: [], hover: [(agent && agent.hover) || config.hoverText].filter(Boolean),
    badge: null, buttons: [], timestamps: { start: session.start }, special: false,
  };
  const show = { stats: true, fun: true, streak: true, addButton: true, context: false, ...config.show };
  for (const f of FEATURES) { try { f(card, { ...ctx, show }); } catch {} }

  // Drops control and direction characters, which could disguise text.
  const cut = (s) => [...s.replace(/[\p{Cc}\p{Cf}]/gu, '')].slice(0, 128).join('').slice(0, 128);
  let details = card.text || card.look.text || 'Working';
  if (session.project && !card.special) details += ` in ${session.project}`;
  const a = {
    type: TYPES[card.look.type] || 0, status_display_type: 0,
    details: cut([details, ...card.suffix].join(' \u00b7 ')), timestamps: card.timestamps, instance: false,
  };
  if (card.line.length) a.state = cut(card.line.join(' \u00b7 '));
  if (card.look.image) {
    a.assets = { large_image: card.look.image };
    if (card.hover.length) a.assets.large_text = cut(card.hover.join(' \u00b7 '));
    if (card.badge) Object.assign(a.assets, { small_image: card.badge.image, small_text: card.badge.text });
  }
  if (card.buttons.length) a.buttons = card.buttons.slice(0, 2);
  return a;
}
module.exports = { compose };
