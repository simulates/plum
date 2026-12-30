'use strict';
const https = (u) => { try { return new URL(u).protocol === 'https:' && u.length <= 512; } catch { return false; } };
module.exports = (card, { config, show }) => {
  const add = (label, url) => { if (label && https(url)) card.buttons.push({ label: label.slice(0, 32), url }); };
  if (show.addButton) add(config.addLabel, config.addUrl);
  if (config.link) add(config.link.label, config.link.url);
};
