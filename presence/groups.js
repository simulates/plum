'use strict';
// Sorts commands and files into broad groups, so the originals never need keeping.
function commandGroup(cmd) {
  const c = String(cmd || '').slice(0, 20000);
  if (/\b(jest|vitest|pytest|playwright test|(npm|pnpm|yarn|bun)( run)? test|(go|cargo|dotnet|mvn|gradle) test|phpunit|rspec|ctest)\b/.test(c)) return 'test';
  if (/\b((npm|pnpm|yarn|bun) (install|i|ci|add)|pip3? install|(cargo|poetry|uv) add|apt(-get)? install|brew install|winget install)\b/.test(c)) return 'install';
  if (/\b((npm|pnpm|yarn|bun)( run)? build|(go|cargo|dotnet|docker) build|tsc|make|cmake|msbuild|webpack|vite build)\b/.test(c)) return 'build';
  if (/(^|[;&|]\s*)(git|gh)\s/.test(c)) return 'git';
  return 'shell';
}
const isCommit = (cmd) => /\bgit\s+(-\S+\s+)*commit\b/.test(String(cmd || '').slice(0, 20000));

const LANGS = {
  ts: ['ts', 'TypeScript'], tsx: ['ts', 'TypeScript'], js: ['js', 'JavaScript'], jsx: ['js', 'JavaScript'], mjs: ['js', 'JavaScript'], cjs: ['js', 'JavaScript'],
  py: ['py', 'Python'], rs: ['rs', 'Rust'], go: ['go', 'Go'], java: ['java', 'Java'], kt: ['kt', 'Kotlin'], swift: ['swift', 'Swift'],
  cs: ['cs', 'C#'], c: ['c', 'C'], h: ['c', 'C'], cpp: ['cpp', 'C++'], cc: ['cpp', 'C++'], hpp: ['cpp', 'C++'], rb: ['rb', 'Ruby'], php: ['php', 'PHP'],
  html: ['html', 'HTML'], css: ['css', 'CSS'], scss: ['css', 'CSS'], sh: ['sh', 'Shell'], ps1: ['sh', 'PowerShell'], sql: ['sql', 'SQL'], lua: ['lua', 'Lua'], md: ['md', 'Markdown'],
};
function language(file) {
  const m = /\.([a-z0-9]+)$/i.exec(String(file || ''));
  const hit = m && Object.hasOwn(LANGS, m[1].toLowerCase()) && LANGS[m[1].toLowerCase()];
  return hit ? { key: hit[0], name: hit[1] } : null;
}
module.exports = { commandGroup, isCommit, language, LANGS };
