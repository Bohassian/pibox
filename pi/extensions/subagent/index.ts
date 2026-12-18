// pibox's subagent tool: Pi's own example extension (shipped in the pinned Pi
// package, examples/extensions/subagent), loaded unchanged, with two limits
// added. README, "Subagents", explains what subagents can access.
//
// Each subagent is a separate `pi` process in the same container, so it has
// the same sandbox as the session that started it: no new files, network or
// keys. The limits close two gaps in the example:
//
// 1. No nesting. A subagent gets the default tools, which would include
//    `subagent` itself, so a subagent could start subagents without end. The
//    first Pi process in the container marks the environment, and Pi
//    processes started from it (subagents, or `pi` run from bash) skip
//    registering the tool.
// 2. Only your own agents (pi/agent/agents/). The example can also run
//    agents from a project's .pi/agents/, which are repo-controlled and can
//    name any model, so an untrusted repo could send its code to a cloud
//    model while your session is on a local one. The example's confirmation
//    prompt doesn't stop this: the model can switch it off with a tool
//    argument.
//
// It also lists your agents, since Pi itself knows nothing of them: to you,
// in one line at startup and in full with /agents; and to the model, in a
// <subagents> section of the system prompt. The tool's own description names
// no agents, so without that the model wouldn't know which exist, and it
// suggests project agents, which limit 2 blocks.
//
// In a subagent, it drops pibox's shared instructions (pi/AGENTS.md, mounted
// at /AGENTS.md) from the system prompt. They're written for the main
// session: editing rules for a tool subagents don't have, and "run the
// tests" next to an agent prompt that forbids it. Each agent file carries
// what its agent needs instead. The project's own AGENTS.md stays.
//
// This file is copied into the image read-only (pi/Dockerfile), so Pi can't
// change it from inside the sandbox.
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { discoverAgents } from "/opt/pi/node_modules/@earendil-works/pi-coding-agent/examples/extensions/subagent/agents.ts";
import registerSubagent from "/opt/pi/node_modules/@earendil-works/pi-coding-agent/examples/extensions/subagent/index.ts";

const MARK = "PIBOX_SUBAGENT_CHILD";
// Kept on globalThis, not in this module, so /reload and session switches,
// which load extensions again in the same process, still see this process
// as the top-level one.
const ROOT = Symbol.for("pibox.subagent.root");
// Where docker-compose.yml mounts pi/AGENTS.md.
const SHARED_AGENTS_MD = "/AGENTS.md";

export default function (pi: ExtensionAPI) {
	const g = globalThis as Record<symbol, unknown>;
	if (g[ROOT] === undefined) g[ROOT] = process.env[MARK] !== "1";
	if (!g[ROOT]) {
		// A subagent. The prompt is rebuilt from these options after this
		// hook, so removing the entry removes the file from the prompt.
		// See docs/extensions.md, "before_agent_start", in the pinned Pi package.
		pi.on("before_agent_start", (event) => {
			const files = event.systemPromptOptions.contextFiles;
			const shared = files.findIndex((f) => f.path === SHARED_AGENTS_MD);
			if (shared !== -1) files.splice(shared, 1);
		});
		return;
	}
	// Inherited by every process this one starts, subagents included.
	process.env[MARK] = "1";

	registerSubagent(pi);

	// Only your own agents ("user" scope), the same ones the tool runs.
	const agents = (cwd: string) =>
		discoverAgents(cwd, "user").agents.sort((a, b) => a.name.localeCompare(b.name));
	const model = (m?: string) => m ?? "your session's model";

	pi.on("session_start", (event, ctx) => {
		if (event.reason !== "startup" || !ctx.hasUI) return;
		const list = agents(ctx.cwd);
		if (list.length === 0) return;
		ctx.ui.notify(
			`Subagents: ${list.map((a) => a.name).join(", ")}. /agents shows what each does and its model.`,
			"info",
		);
	});

	// Before every run, so edits to the agent files apply on the next prompt.
	// Setting a section (not returning a new systemPrompt) lets Pi send only
	// what changed, which is nothing on most turns.
	// See docs/extensions.md, "before_agent_start", in the pinned Pi package.
	pi.on("before_agent_start", (event, ctx) => {
		const list = agents(ctx.cwd);
		if (list.length === 0) return;
		event.systemPromptOptions.sections.subagents = [
			"The `subagent` tool runs these agents. Each works in its own context window, " +
				"and only its final answer comes back to you:",
			...list.map((a) => `- ${a.name} (${a.model ?? "your model"}): ${a.description}`),
			"Use only these names, and leave `agentScope` unset: project agents (.pi/agents/) are disabled here.",
			"To keep your own context small, hand a search that would mean reading many files " +
				"to an agent whose description fits.",
		].join("\n");
	});

	pi.registerCommand("agents", {
		description: "List your subagents: what each does, its model and tools",
		handler: async (_args, ctx) => {
			const list = agents(ctx.cwd);
			ctx.ui.notify(
				list.length === 0
					? "No agents in pi/agent/agents/."
					: list
							.map(
								(a) =>
									`${a.name}: ${a.description}\n  model: ${model(a.model)}` +
									`\n  tools: ${a.tools?.join(", ") ?? "the default tools"}`,
							)
							.join("\n"),
				"info",
			);
		},
	});

	pi.on("tool_call", (event) => {
		if (event.toolName !== "subagent") return;
		const scope = (event.input as { agentScope?: string }).agentScope;
		if (scope !== undefined && scope !== "user") {
			return {
				block: true,
				reason:
					'pibox runs only the user\'s own agents (agentScope "user"). Project-local agents (.pi/agents/) are disabled.',
			};
		}
	});
}
