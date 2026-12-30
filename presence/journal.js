'use strict';
// Streak, level and token totals, kept on this computer. Stores dates and
// numbers only. Sessions are told apart by a one-way code, never by name.
const fs = require('fs');
const crypto = require('crypto');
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
  // Tokens for one session. Safe to repeat, as each session keeps one entry.
  record(transcript, t) {
    const today = day(this.now());
    const before = JSON.stringify([this.data.today, this.data.biggest]);
    if (t.tokens > (this.data.biggest || 0)) this.data.biggest = t.tokens;
    if (t.day === today && t.dayTokens > 0) {
      if (!this.data.today || this.data.today.day !== today) this.data.today = { day: today, sessions: {} };
      this.data.today.sessions[crypto.createHash('sha256').update(transcript).digest('hex').slice(0, 16)] = t.dayTokens;
    }
    if (JSON.stringify([this.data.today, this.data.biggest]) !== before) this.dirty = true;
    if (this.dirty && this.now() - this.saved > 60000) this.save();
  }
  save() {
    this.dirty = false;
    this.saved = +this.now();
    try { fs.writeFileSync(`${this.file}.tmp`, JSON.stringify(this.data), { mode: 0o600 }); fs.renameSync(`${this.file}.tmp`, this.file); } catch {}
  }
  view() {
    const t = this.data.today;
    return {
      streak: this.data.streak, level: Math.floor(Math.sqrt(this.data.minutes / 60)) + 1, biggest: this.data.biggest || 0,
      today: t && t.day === day(this.now()) ? Object.values(t.sessions).reduce((a, b) => a + b, 0) : 0,
    };
  }
}
module.exports = { Journal, day };
