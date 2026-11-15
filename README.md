# pibox

Runs the [Pi](https://pi.dev) coding agent in a Docker sandbox, pointed at whatever models and tools you attach to its network: local, on your LAN, or, later, in the cloud through a proxy. Pi has no approval prompts by design. The sandbox is what limits it, and this README says exactly what it can reach.

Setup order: [prerequisites](#prerequisites) → [sandbox network](#sandbox-network) → [build](#build) → [configure a backend](#configure-a-backend) → [run](#run) → [verify the sandbox](#verify-the-sandbox).

Everything lives in this checkout. What's yours (`.env`, `pi/agent/`, `pi/sessions/`) is gitignored, so `git pull` brings in updates without touching it.

## What Pi can access

| | Access |
|---|---|
| **Your project** | The folder you launch pibox on, mounted read-write at `/workspace`. Nothing else from your filesystem. pibox refuses `/`, `/home`, `$HOME`, and any folder that is, contains or sits inside the pibox checkout (its launcher and `.env` run on the host), and requires a git repo. |
| **The project's `.git`** | Read-only. Pi can run `git status`/`diff`/`log` but can't commit, rewrite history or plant hooks. |
| **Your Pi config** | A working copy of `pi/agent/`, read-write, so Pi can be customized from inside (settings, skills, extensions, saved credentials). What Pi changes there is kept only if you approve it when the session ends: see [Config changes need your approval](#config-changes-need-your-approval). |
| **Shared instructions** | `pi/AGENTS.md` in this checkout, read-only, at `/AGENTS.md`. |
| **Models, MCP servers, tool instructions** | Whatever the backend's `models.json`, `mcp.json` and instructions file say (see [Configure a backend](#configure-a-backend)). All three are mounted read-only, so Pi can't repoint itself. |
| **Sessions** | One dir per project, `pi/sessions/<name>-<hash>/` (gitignored), so `/resume` never mixes projects. |
| **Network** | Only the sandbox network, which is internal: it reaches the containers attached to it, with no internet, no LAN and no host services. `PI_OFFLINE=1`, `PI_SKIP_VERSION_CHECK=1` and `PI_TELEMETRY=0` are set as well. |
| **Privileges** | Runs as your UID, all capabilities dropped, `no-new-privileges`, 512-process limit, throwaway tmpfs home. |

Anything Pi writes in the project can still run on the host later: `package.json` scripts, `Makefile`, `.envrc`, `.vscode/tasks.json`, a nested repo's `.git/hooks`. Commit before each session, and review the diff before you run anything it touched.

## Prerequisites

- Docker with Compose v2. Commands assume your user can run `docker`. If it can't, prefix them with `sudo`, and set `PIBOX_DOCKER="sudo docker"` in `.env` for the launcher.
- A backend for Pi to talk to: at least one OpenAI-compatible model server attached to the sandbox network, and optionally MCP servers.

## Sandbox network

Pi and its backends share one Docker network, created once outside compose so no project's `down` deletes it:

```bash
docker network create --internal \
  -o com.docker.network.bridge.inhibit_ipv4=true pibox-sandbox
```

- `--internal`: the bridge has no route off the host (no internet, no LAN).
- `inhibit_ipv4`: the host gets no address on the bridge. Without it, containers could reach any host service listening on `0.0.0.0` through the gateway (verified 2026-10-30, Docker 29.9.2).

`bin/pibox` checks both properties on every launch and refuses to start if either is missing. To use another name, set `PIBOX_NETWORK` in `.env` (and in each backend's `.env`).

## Build

```bash
cp .env.example .env       # your settings; gitignored
docker compose build pi    # needs internet once: node image, apt, npm (from pi/package-lock.json)
```

On its first run, `pibox` creates your Pi config dir, `pi/agent/`, from `pi/agent.example/`; its `README.md` explains each file. `pi/agent/` is yours and gitignored: put your settings, personal `AGENTS.md` and skills there.

## Config changes need your approval

Pi's config dir loads in every project without a trust prompt. So a confused model, or a prompt injection in one project, could leave instructions, a skill or an extension there that would affect every later session in every project, and nothing in the project you were working on would show it. pibox makes those changes visible and puts you in charge of them:

1. At launch, `pibox` copies `pi/agent/` into `pi/pending/` and gives Pi the copy.
2. Pi uses the copy freely during the session. Its changes take effect right away, but only in that session.
3. When Pi exits, `pibox` compares the copy with `pi/agent/`. If nothing changed, you see nothing. Otherwise it shows the diff and asks `Keep these changes to Pi's config? [y/N]`. Yes replaces `pi/agent/` (the old one is kept in `pi/agent.prev/`); anything else discards them.

This covers changes you asked for, too, such as `/settings`, `/login` or a skill you had Pi write: you'll see them and say yes. The review itself is built not to be fooled by what it shows:

- Control characters are shown as text (`^[`), so escape sequences can't hide lines or fake the prompt.
- Credentials (`auth.json`, `mcp-auth.json`) are reported as changed, never printed.
- A new or changed symlink, or any special file such as a fifo, could point at or hang the host side. pibox never applies those: the session's changes go to `pi/unapplied/` for you to inspect, and nothing is kept.
- If the session ends without a review (its terminal closed, or it crashed), the next `pibox` asks before starting. Without a terminal to ask in, it refuses to start.
- If `pi/agent/` changed during the session (say, another session's changes were approved), nothing is overwritten: the changes go to `pi/unapplied/` to copy over by hand.

## Configure a backend

A backend is whatever serves Pi's models and tools on the sandbox network. pibox knows nothing about any particular one; the backend describes itself in a few files, which you point at in `.env` (absolute paths):

| Setting | Mounted at | What |
|---|---|---|
| `PIBOX_MODELS_CONFIG` | `/pi-agent/models.json` (read-only) | Pi's providers and models (Pi's `docs/models.md`). Default `pi/defaults/models.json`: no providers. |
| `PIBOX_MCP_CONFIG` | `/pi-agent/mcp.json` (read-only) | Pi's MCP servers. Default `pi/defaults/mcp.json`: none. Pi expands `${VAR}` only in `env`/`headers`, not `url`, so swap servers by pointing at another file. `/mcp` exposure toggles won't save, so edit the file instead. |
| `PIBOX_INSTRUCTIONS` | `/pi-agent/APPEND_SYSTEM.md` (read-only) | How to use the backend's tools, appended to Pi's system prompt. Default `pi/defaults/APPEND_SYSTEM.md`: empty. A project's own `.pi/APPEND_SYSTEM.md`, once you trust the project, replaces this file instead of adding to it. |
| `PIBOX_BACKEND` | not mounted; runs on the host | Optional lifecycle script. `up` runs before Pi starts and must print the model to start on (`provider/id`) as its last stdout line; `down` runs when Pi exits, even if the session is interrupted. It runs as you, outside the sandbox, so only point it at a script you've read. |
| `PIBOX_MODEL` | | Optional: start on this model instead of the backend's answer. Without either, Pi uses `defaultModel` from `pi/agent/settings.json`. |

Every URL in those files has to be reachable from the sandbox network: the service must be attached to it (`networks:` with the network as `external`) and addressed by its container name. Backend-specific Pi settings, such as a default model or per-model compaction, go in your own `pi/agent/settings.json`.

## Run

Put `bin/` on your PATH, or symlink the launcher:

```bash
ln -s "$PWD/bin/pibox" ~/.local/bin/pibox
```

Then `pibox` (current dir) or `pibox /path/to/project`. Extra arguments go to Pi: `pibox . --model <provider>/<id>`.

Pi loads instructions from three `AGENTS.md` files, in this order:

1. Yours, `pi/agent/AGENTS.md`: personal preferences, loaded everywhere.
2. The shared `pi/AGENTS.md` in this checkout: how to work in the sandbox, loaded everywhere.
3. The project's own `AGENTS.md`, if it has one. Backends can ship templates for these.

## Verify the sandbox

From this checkout, with the backend running. These call Docker Compose directly, which reads `.env` but mounts `pi/agent/` with no review; they don't change it.

```bash
# MCP servers reachable (want: each server in your mcp.json, with its tools)
docker compose run --rm pi mcp list
# Internet blocked (want: blocked: EAI_AGAIN or similar, never LEAK)
docker compose run --rm --entrypoint node pi -e "fetch('https://pi.dev').then(()=>console.log('LEAK'),e=>console.log('blocked:',e.cause?.code))"
# No route out by IP either, bypassing DNS (want: blocked: ENETUNREACH or similar, never LEAK)
docker compose run --rm --entrypoint node pi -e "fetch('http://1.1.1.1').then(()=>console.log('LEAK'),e=>console.log('blocked:',e.cause?.code))"
# Host has no address on the sandbox bridge (want: no output)
id="$(docker network inspect pibox-sandbox -f '{{.Id}}')"
ip -4 -o addr show "br-${id:0:12}"
# Host's other addresses unroutable (want: blocked: ENETUNREACH for each, never HOST REACHABLE).
# Needs a listener on all interfaces first, in another terminal:
#   python3 -m http.server 8999 --bind 0.0.0.0
docker compose run --rm --entrypoint node pi -e "for (const h of process.argv.slice(1)) fetch('http://'+h+':8999/',{signal:AbortSignal.timeout(5000)}).then(()=>console.log(h,'HOST REACHABLE'),e=>console.log(h,'blocked:',e.cause?.code ?? e.name))" 172.17.0.1 "$(hostname -I | awk '{print $1}')"
```

## Dependencies

Supply-chain rules are in `AGENTS.md`: releases at least 14 days old, exact pins, `npm ci` from the lockfile, install scripts off (`pi/.npmrc`, plus `--ignore-scripts` in the Dockerfile).

- **Pi**: `@earendil-works/pi-coding-agent@1.5.0` in `pi/package.json`, full tree with integrity hashes in `pi/package-lock.json`. 1.5.0 (released 2026-11-02) is an **approved exception** to the 14-day rule: 1.4.0 pins `undici` and `minimatch` versions with open advisories (1 high, 2 moderate), and 1.5.0 audits clean. The lock was resolved with `--before=2026-11-03`. Besides Pi's own `@earendil-works/*` 1.5.0 packages, these came in under 14 days old, required by 1.5.0's pins and ranges: `@aws-sdk/*` and `@smithy/*` (Bedrock provider, 2026-10-28 to 10-30), `minimatch@11.0.3` and `@isaacs/nonrecursive-glob-match@1.0.3` (10-28), `@types/node@26.6.6` (10-28), `bowser@2.15.0` (10-26), `tslib@2.9.1` (10-30), `ws@8.22.1` (10-31). Two packages have install scripts (`@google/genai`, `protobufjs`, same as before); they don't run.
- **Base image**: `node:24-bookworm-slim` is a moving tag, not yet pinned to an exact release or digest.

To bump Pi: change the version in `pi/package.json`, regenerate the lockfile with a cutoff 14 days back, review it, rebuild, and bump the `image:` tag in `docker-compose.yml`:

```bash
docker run --rm -u "$(id -u):$(id -g)" -e HOME=/tmp -v "$PWD/pi:/w" -w /w \
  node:24-bookworm-slim npm install --package-lock-only --ignore-scripts --before=YYYY-MM-DD
```

If a backend indexes Pi's docs, refresh them from the new image too (they're at `/opt/pi/node_modules/@earendil-works/pi-coding-agent/{README.md,docs}`).

## Using it with concord

[concord](../concord) launches pi with a pinned model behind a local enforcement proxy. pibox is meant to work as a Linux sandbox for it, but that isn't wired yet. What's missing:

- A way for the sandboxed pi to reach concord's proxy. Concord's proxy listens on host loopback, which the sandbox network can't reach by design. The likely answer is a Unix socket mounted into the container.
- Extra mounts for concord's generated extension and per-session config dir (including the targets of its symlinks).
- A non-TTY mode with a clean stdout for `pi --mode rpc` / `--mode json`.

## Layout

| Path | What |
|---|---|
| `bin/pibox` | The launcher: checks the project, the config files and the network, runs the backend hook, starts Pi, and reviews its config changes. |
| `docker-compose.yml` | The `pi` service and the external sandbox network. |
| `.env.example` | Settings; copy to `.env` (gitignored). |
| `pi/Dockerfile`, `pi/package*.json`, `pi/.npmrc` | The Pi image and its pinned dependency tree. |
| `pi/AGENTS.md` | Shared instructions for working in the sandbox, mounted read-only at `/AGENTS.md`. |
| `pi/agent.example/` | The starting point for your `pi/agent/`, with a README explaining each file. |
| `pi/defaults/` | Empty `models.json`, `mcp.json` and `APPEND_SYSTEM.md`, used until you configure a backend. |
| `pi/agent/` | Your Pi config (gitignored). |
| `pi/agent.prev/`, `pi/pending/`, `pi/unapplied/` | The config before your last approval, working copies of running or unreviewed sessions, and changes pibox didn't apply (all gitignored). |
| `pi/sessions/` | Per-project session transcripts (gitignored). |
