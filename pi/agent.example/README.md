# Your Pi config

This is Pi's config dir, mounted at `/pi-agent` inside the sandbox. It's yours:
`pi/agent/` is gitignored, and `bin/pibox` creates it from `pi/agent.example/` on
first run. Pi doesn't read this README.

Pi works on a copy of this dir. When a session ends, anything it changed here is
shown to you, and kept only if you approve (main README, "Config changes need
your approval"). That includes changes you asked for, such as `/settings`,
`/login`, or a skill you had Pi write.

| File | What |
|---|---|
| `settings.json` | Pi's settings (Pi's `docs/settings.md`): default model, compaction per model, resource paths. `extensions` loads pibox's subagent tool from the image; remove that entry to turn subagents off. Backends may suggest settings to merge in here. |
| `AGENTS.md` | Your personal instructions, loaded in every project before the shared `pi/AGENTS.md` and the project's own `AGENTS.md`. |
| `agents/` | Subagents the `subagent` tool can start: one Markdown file each, with `name`, `description`, and optionally `tools` and `model` in the frontmatter (main README, "Subagents"). The four here are Pi's samples (MIT), without their model lines, so they use your session's model. |
| `prompts/` | Prompt templates, typed as `/<name>`. The three here chain subagents: `/implement` (scout → planner → worker), `/scout-and-plan`, `/implement-and-review`. |
| `skills/` | Your skills, one directory per skill with a `SKILL.md` (Pi's `docs/skills.md`). Add `disable-model-invocation: true` to a skill's frontmatter to make it load only when you type `/skill:<name>`. |
| `extensions/`, `themes/` | Optional; see Pi's docs. Extensions are code that runs inside the sandbox in every project. |
| `auth.json`, `mcp-auth.json` | Credentials Pi saves. Pi can read them, and reviews show only whether they changed. |
| `models.json`, `mcp.json`, `APPEND_SYSTEM.md` | Empty mount points only. Pi sees your backend's read-only `models.json`, `mcp.json` and `instructions.md` here instead (`backend/`, or `PIBOX_BACKEND_DIR` in `.env`), so edit those. `bin/pibox` creates these placeholders. |
