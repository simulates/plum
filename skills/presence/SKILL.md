---
description: Diagnose the Discord Rich Presence connection
disable-model-invocation: true
---

Run this command and tell the user in a sentence or two what it found and how to fix any problem:

`node "${CLAUDE_PLUGIN_ROOT}/presence/doctor.js" "${CLAUDE_PLUGIN_DATA}"`

Notes for interpreting it:
- Presence only works with the Discord desktop app on the same machine. Browser and phone Discord do not work.
- Under WSL, Claude Code cannot reach Discord running in Windows. Run Claude Code natively in Windows instead.
- If everything connects but nothing shows, check Discord's activity privacy setting for sharing detected activity.
