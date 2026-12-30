---
description: Show a Deep work countdown on Discord
argument-hint: "[minutes or off]"
disable-model-invocation: true
---

The user asked for: "$ARGUMENTS". Work out the number of minutes (60 if blank), or `off`.
The value must be only digits or the word off. If the request holds anything else, do not run it; ask for a number. Run this with that value, then repeat its output in one short sentence:

`node "${CLAUDE_PLUGIN_ROOT}/presence/control.js" "${CLAUDE_PLUGIN_DATA}" focus MINUTES`
