'use strict';
// Streak and level, kept on this computer. Stores dates and minutes only.
const fs = require('fs');
const day = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

class Journal {
  constructor(file, now = () => new Date()) {
    this.file = file; this.now = now; this.last = 0; this.saved = 0;
    this.data = { lastDay: '', streak: 0, minutes: 0 };
    try { Object.assign(this.data, JSON.parse(fs.readFileSync(file, 'utf8'))); } catch {}
  }
  tick(active) {
    const now = this.now();
    if (active) {
      const today = day(now);
      if (this.data.lastDay !== today) {
        const y = new Date(now); y.setDate(y.getDate() - 1);
        this.data.streak = this.data.lastDay === day(y) ? this.data.streak + 1 : 1;
        this.data.lastDay = today;
        this.saved = 0;
      }
      // Gaps longer than 10s are sleep or suspend, not coding.
      if (this.last && now - this.last < 10000) this.data.minutes += (now - this.last) / 60000;
      if (now - this.saved > 60000) this.save();
    }
    this.last = active ? +now : 0;
  }
  save() {
    this.saved = +this.now();
    try { fs.writeFileSync(`${this.file}.tmp`, JSON.stringify(this.data), { mode: 0o600 }); fs.renameSync(`${this.file}.tmp`, this.file); } catch {}
  }
  view() { return { streak: this.data.streak, level: Math.floor(Math.sqrt(this.data.minutes / 60)) + 1 }; }
}
module.exports = { Journal };
