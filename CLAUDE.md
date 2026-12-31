# Plum

Discord Rich Presence and statistics for Claude Code, Codex and OpenCode. This
folder is both the Claude Code plugin and its marketplace (`plum@plum`), and it
also holds the Codex manifest (`.codex-plugin/plugin.json`, `hooks/codex.json`)
and the OpenCode plugin (`opencode/index.js`).
Repo: `simulates/plum`. Page: `docs/`, served at https://simulates.github.io/plum/.

## How it works

1. `hooks/hooks.json` runs `presence/hook.js` on Claude Code events, and
   `hooks/codex.json` does the same for Codex. It writes a small session note to
   the shared data folder (`~/.plum`, or `PLUM_DATA_DIR`) and starts the helper
   if needed. The OpenCode plugin calls the same recorder in-process and writes a
   tiny counts-only record. Its TUI part (`opencode/tui.js`) leaves a marker of
   open session codes while a terminal window is open, because OpenCode's
   background server outlives the window.
2. `presence/daemon.js` is the single background helper. It reads the notes,
   counts totals from the transcript (`stats.js` for Claude Code, `codex.js` for
   Codex rollouts, compact records for OpenCode), builds the card
   (`compose.js` plus `presence/features/*.js`, in order) and sends it over
   Discord's local socket (`ipc.js`).
3. `app.json` holds the public Discord Application ID, wording, activity types,
   picture names and button link. `art/` must match the Rich Presence assets
   uploaded to the Discord application, by file name.

Limits from Discord: about 5 updates per 20 seconds, 128 characters per text
field, 2 buttons, activity types 0, 2, 3 and 5 only.

## Rules

- **Privacy comes first.** Never send or store prompts, replies, code, command
  text, output, file names, paths, branches, error text, task titles or private
  model names. The project folder name stays off by default.
- No internet access and no dependencies. A test enforces the first.
- Hooks must never fail or slow a session. Errors are swallowed on purpose.
- No Claude, Anthropic or Discord logos or mascots, and do not put "Claude Code"
  in the product name. Say "unofficial".
- Label recreated Discord cards as illustrations. Never present one as real.
- Never commit a bot token or client secret. Plum needs neither.
- Do not claim something works on an operating system until it has been tried.

## Working on it

- Run `node tests/run.js` and `claude plugin validate .` before each commit.
- Add a feature as one file in `presence/features`, listed in `compose.js`, with
  a test.
- When Plum is installed from this folder, edits load on `/reload-plugins` or a
  restart. The helper keeps old code until all sessions close for about 40
  seconds, or until the version goes up.
- **Every release needs a higher `version` in `.claude-plugin/plugin.json`.**
  Users only receive an update when it changes. Never lower it; to undo a
  release, publish the old code with a higher number.

## State

- Works on real Discord on Windows (first seen on 1.5.0).
- Codex and OpenCode support added in 1.9.0. OpenCode status was seen live on
  Windows (OpenCode 2.6.7); the Codex plugin installed and its hooks loaded on
  Windows (Codex CLI 0.180.0).
- Not yet checked: model name and token fixes from 1.5.1, status pictures, the
  Get Plum button as seen by a friend, the `claude-cli://` install link, macOS
  and Linux.
- Known gap: users need Node.js 18+. A small standalone program would remove
  that and most of the memory use.

## Dollar estimate and extra stat

- One setting, `extra_stat`, off by default. Shown by `presence/features/extra.js`.
  It is plain text, not a picker: the `options` key stops the plugin loading on
  Claude Code before 2.1.271.
- Always label amounts as an estimate, such as "≈ $4.20 API value", because most
  people pay a subscription and are not charged this.
- Prices live only in `presence/prices.js`, with the date checked. Take them from
  Anthropic's official pricing page and match exact model families. When they
  change, update the date there and in the README.
- Unknown or non-Claude models show no amount, never a guess. One unpriced reply
  hides the amount for the whole session.
- Do not count one reply twice. It can span several transcript lines with the
  same message ID.
- Subagent work is not counted, for tokens or dollars.
- Daily totals and the biggest session are stored only when chosen, as numbers
  under a one-way code. Never store the transcript path.
