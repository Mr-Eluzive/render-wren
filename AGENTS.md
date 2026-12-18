# Using pstack in RenderWren

When using pstack, resolve its slash commands as skills under `.agents/skills/pstack/skills/<name>/SKILL.md`. Read referenced skills as needed. The upstream agent briefs live in `.agents/skills/pstack/agents/`.

Use Codex's configured model and reasoning settings. Skip Cursor's setup wizard and global rules. Translate Cursor tool references to available Codex tools. Use subagents only when authorized and available. Otherwise perform the steps directly and identify any independent review that could not be done. Report missing verification capabilities explicitly.

## UI SDK

Before using UI SDK, follow the `ui-sdk` skill if installed and read `node_modules/@ui-sdk/react/docs/llms.txt`.

When building a new component, also search `node_modules/@ui-sdk/react/docs/core.md` by heading and read `node_modules/@ui-sdk/react/docs/rendering.md`.
