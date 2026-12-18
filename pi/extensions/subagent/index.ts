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
// It also lists your agents: one line at startup, and in full with /agents.
// Pi lists prompt templates at startup but knows nothing of agents, which
// only this extension uses.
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

export default function (pi: ExtensionAPI) {
	const g = globalThis as Record<symbol, unknown>;
	if (g[ROOT] === undefined) g[ROOT] = process.env[MARK] !== "1";
	if (!g[ROOT]) return;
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
