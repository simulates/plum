'use strict';
// Lets a helper left over from an older version step aside after an update.
const path = require('path');
const fs = require('fs');
function own() {
  try { return String(JSON.parse(fs.readFileSync(path.join(__dirname, '../.claude-plugin/plugin.json'), 'utf8')).version || '0'); } catch { return '0'; }
}
function newer(a, b) {
  const [x, y] = [a, b].map((v) => String(v || '0').split('.').map((n) => parseInt(n, 10) || 0));
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  return false;
}
module.exports = { own, newer };
