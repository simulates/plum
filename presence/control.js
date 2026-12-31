'use strict';
// node control.js [data dir] focus|hide <minutes, or off>
const fs = require('fs');
const path = require('path');
const { prepareDataDir } = require('./paths');
const args = process.argv.slice(2);
let dir, action, amount;
if (args[0] === 'focus' || args[0] === 'hide') {
  dir = prepareDataDir(process.env);
  [action, amount = '60'] = args;
} else {
  [dir, action, amount = '60'] = args;
}
const minutes = amount === 'off' ? 0 : Number(amount);
if (!dir || !['focus', 'hide'].includes(action) || !(minutes >= 0 && minutes <= 1440)) {
  console.log('Use focus or hide, then minutes from 1 to 1440, or off.');
  process.exit(1);
}
const file = path.join(dir, 'control.json');
let c = {};
try { c = JSON.parse(fs.readFileSync(file, 'utf8')); } catch {}
const until = minutes ? Date.now() + minutes * 60000 : 0;
if (action === 'focus') { c.focusFrom = Date.now(); c.focusUntil = until; } else c.hideUntil = until;
fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
fs.writeFileSync(file, JSON.stringify(c), { mode: 0o600 });
console.log(minutes ? `${action} is on for ${minutes} minutes.` : `${action} is off.`);
