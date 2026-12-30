# Security

## How Plum protects you

- No dependencies, so there is no outside code to trust
- No server and no internet connections. It talks only to the Discord app on
  your computer. A test fails if network code is ever added
- API keys and other shell settings are not passed to its background process
- Its files can be read only by your user account on macOS and Linux
- On macOS and Linux it ignores Discord connections owned by another user
- Buttons accept `https` links only
- Hidden and direction-changing characters are removed from the card

## What it cannot protect against

- Programs already running as you, which can read the same files Plum can
- What Discord does with a status once it has it
- Someone changing the plugin at its source. Review updates before installing

Plum recognises commands by pattern, so a rare one could be labelled wrongly.
The command itself still never leaves your computer.

## Report a problem

Please report privately through the Security tab of the GitHub repository, not
in a public issue. The publisher needs to switch on private vulnerability
reporting there first.
