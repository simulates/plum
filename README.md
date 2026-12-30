<p align="center">
  <a href="https://simulates.github.io/plum/"><img src="docs/img/banner.jpg" alt="Plum. Your coding, live on Discord." width="100%"></a>
</p>

<h1 align="center">Plum</h1>
<p align="center"><b>Your bugs are now boss fights on Discord.</b><br>Discord Rich Presence and statistics for Claude Code.</p>

## Install

**You need** Claude Code, [Node.js](https://nodejs.org) 18 or later, and the
Discord desktop app on the same computer.

1. Run this in your terminal:

   ```bash
   claude plugin install plum --marketplace simulates/plum
   ```

2. Restart Claude Code.
3. Open Discord, then send Claude a message. Your status appears.

There is nothing to set up. Prefer one click? Use the
**[Add to Claude Code](https://simulates.github.io/plum/)** page.

**Nothing showing?** Run `/plum:presence` in Claude Code.

<details>
<summary><b>Update, change settings or remove</b></summary>

**Update automatically.** Claude Code leaves this off for community plugins. Run
`/plugin`, open the **Marketplaces** tab, select **plum** and turn on
auto-update. New versions load the next time you start Claude Code.

**Update by hand:**

```bash
claude plugin marketplace update plum
claude plugin update plum@plum
```

**Change settings:** run `/plugin configure plum@plum` in Claude Code.

**Remove:**

```bash
claude plugin uninstall plum@plum
```

This also deletes everything Plum kept, including your streak. Add `--keep-data`
to keep it. To pause Plum without removing it, disable it in `/plugin`.

</details>

## On your profile

<img src="docs/img/on-discord.jpg" alt="Discord card reading Playing Plum, Editing code, with model, tokens, lines changed, a timer and a Get Plum button" width="100%">

<sub>Recreated in high resolution with sample numbers.</sub>

## Why Plum

<table><tr>
<td width="33%"><img src="docs/img/live.jpg" alt="Live status: editing code, running tests, shipped a commit"></td>
<td width="33%"><img src="docs/img/boss.jpg" alt="Boss fights: some bugs fight back"></td>
<td width="33%"><img src="docs/img/private.jpg" alt="Privacy: prompts, code, command text, file names and error messages are never shared"></td>
</tr></table>

- **Boss fights.** Tests keep failing? Friends see "Fighting a stubborn bug,
  round 4". Then "Bug defeated after 5 rounds".
- **Changes as you work.** Its own picture for editing, testing, reading,
  browsing and waiting, with a badge for your language.
- **Private.** No server, no accounts, no tracking, no dependencies.

<sub>Slides are illustrations. Discord decides the final layout.</sub>

## What it shows

- What is happening: thinking, editing, running tests, reading, waiting for you
- The step Claude is on and the language you are working in
- The model, tokens used, lines changed and commands run
- Boss fights when tests keep failing, and celebrations when you win
- Your coding streak and level

Tokens are new input plus output. Re-read cached text and subagent work are not
counted, so the number will not match your usage page.

## Add one extra stat

Off by default. Run `/plugin configure plum@plum` and set **Extra stat** to one
of these words:

| Type | Friends see |
| :- | :- |
| `value` | ≈ $4.20 API value |
| `saved` | ≈ $9.10 saved by caching |
| `today` | 310K tokens today |
| `biggest` | Biggest session 1.2M tokens |
| `off` | Nothing extra |

**The dollar amounts are estimates, not your bill.** They show what this session
would cost at Anthropic's public API prices, checked on 30 December 2026. Most
people pay a subscription and are not charged this.

- Subagent work is not included, so the real figure can be higher.
- If any reply came from a model Plum has no price for, no amount is shown.
- `today` and `biggest` count from when you choose one of them.

## Colour themes

Plum adds eight themes, including Royal Plum. Run `/theme` in Claude Code to
pick one.

## Privacy in plain words

**Anyone who can see your Discord activity can see this:**

| Shared | Example | Turn it off with |
| :- | :- | :- |
| What is happening | Editing code | `/plum:hide` |
| Session timer | 12:34 | `/plum:hide` |
| How many sessions are open | 3 sessions open | `/plum:hide` |
| Model, tokens, lines, commands, language, step | Opus 5.6, 84K tokens | Show session stats |
| Fun moments | Bug defeated after 5 rounds | Fun moments |
| Streak and level | Day 12 streak | Show streak and level |
| Get Plum button | A link to Plum | Show the Get Plum button |

**Shared only if you switch it on:** your project folder name, how full Claude's
context is, one extra stat (such as estimated API value or tokens today), and a
button with your own link.

**Never shared:**

- Your prompts and Claude's replies
- Your code
- Commands you run, and what they print
- File names, folder paths and branch names
- Private model names, which show as "Custom model"
- Error messages and task titles
- Your account details, keys or passwords

See `SECURITY.md` for how Plum is protected and how to report a problem.

**How it works:** Plum reads your session record on your own computer to count
the totals. It passes the finished card to the Discord app on that computer,
and Discord shows it. Plum has no server, no accounts, no tracking and no ads,
and it makes no internet connections of its own.

**What Plum keeps on your computer:**

- Your settings
- The last card it showed
- Your streak: the last day you coded, the number of days, and total minutes
- If you choose `today` or `biggest`: today's tokens for each session, under a
  scrambled code, and the size of your biggest session
- While a session is open, a small note with its status, model, language and
  where its session record is. This is deleted when the session ends, or the
  next time Plum checks if Claude Code closed unexpectedly

Once Discord has your status, Discord's own privacy policy applies.

## Commands

| Command | What it does |
| :- | :- |
| `/plum:hide 60` | Hides your status for 60 minutes |
| `/plum:hide off` | Shows it again |
| `/plum:focus 60` | Shows a 60 minute Deep work countdown |
| `/plum:focus off` | Ends the countdown |
| `/plum:presence` | Checks the connection and explains any problem |

Change any setting with `/plugin configure plum@plum`.

## Is it lightweight?

Each Claude Code action takes about 20 ms, in the background, so Claude does not
wait for it. Plum uses close to no processor time and around 50 to 90 MB of
memory while a session is open. It closes itself about 30 seconds after your
last session ends. These were measured on Linux.

## Common questions

**Nothing shows on Discord.** Check that the desktop app is open and that
sharing your activity is switched on in Discord's settings. Then run
`/plum:presence`.

**I cannot see my own buttons.** Discord often hides them from you. Ask a friend
to look.

**Does it work in the browser, on a phone or under WSL?** No. Discord only
accepts a status from an app on the same computer.

**Why did it miss my tests?** Plum recognises common test commands, such as
`npm test` and `pytest`.

## The artwork

<img src="docs/img/icons.jpg" alt="The full set of Plum icons and language badges" width="100%">

## Run your own version

Create an application at https://discord.com/developers/applications, upload
the PNGs in `art` as Rich Presence assets with the same names, and put its
Application ID in `app.json`. That file also sets the wording, activity type,
picture and button link. Never add a bot token or client secret.

## For developers

`presence/hook.js` records events, `stats.js` counts totals, and `compose.js`
builds the card by running each file in `presence/features` in order. To add an
idea, write one file there and list it in `compose.js`. Run the tests with
`node tests/run.js`. Plans are in `ROADMAP.md`.

Ideas, boss names and rare lines are welcome as issues.

## Licence

MIT. See [LICENSE](LICENSE).

---

Plum is an unofficial community plugin, not made or endorsed by Anthropic or
Discord.
