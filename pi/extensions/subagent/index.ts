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
// This file is copied into the image read-only (pi/Dockerfile), so Pi can't
// change it from inside the sandbox.
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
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
