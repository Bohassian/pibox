# pibox

Runs the [Pi](https://pi.dev) coding agent in a Docker sandbox, pointed at the models and tools you choose: local models, model servers elsewhere on your network, and cloud APIs such as Claude, reached through a gateway you control. Pi has no approval prompts by design. The sandbox is what limits it, and this README says exactly what it can reach.

Setup order: [prerequisites](#prerequisites) → [sandbox network](#sandbox-network) → [build](#build) → [configure a backend](#configure-a-backend) → [run](#run) → [verify the sandbox](#verify-the-sandbox).

Everything lives in this checkout. What's yours (`.env`, `backend/`, `pi/agent/`, `pi/sessions/`) is gitignored, so `git pull` brings in updates without touching it.

## What Pi can access

| | Access |
|---|---|
| **Your project** | The folder you launch pibox on, mounted read-write at `/workspace/<hash>/<name>`, a path of its own (see [Project trust](#project-trust)). Nothing else from your filesystem. pibox refuses `/`, `/home`, `$HOME`, and any folder that is, contains or sits inside the pibox checkout or your backend dir (the launcher and `.env` run on the host; the backend configures every session), and requires a git repo. |
| **The project's `.git`** | Read-only. Pi can run `git status`/`diff`/`log` but can't commit, rewrite history or plant hooks. |
| **Your Pi config** | A working copy of `pi/agent/`, read-write, so Pi can be customized from inside (settings, skills, extensions, saved credentials). What Pi changes there is kept only if you approve it when the session ends: see [Config changes need your approval](#config-changes-need-your-approval). |
| **Shared instructions** | `pi/AGENTS.md` in this checkout, read-only, at `/AGENTS.md`. |
| **Models, MCP servers, tool instructions** | Whatever your backend's `models.json`, `mcp.json` and `instructions.md` say (see [Configure a backend](#configure-a-backend)). All three are mounted read-only, so Pi can't repoint itself. |
| **Sessions** | One dir per project, `pi/sessions/<name>-<hash>/` (gitignored), so `/resume` never mixes projects. |
| **Network** | Only the sandbox network, which is internal: no internet, no LAN and no host services. Pi reaches the containers attached to it (your model and MCP servers) and the gateway. `PI_OFFLINE=1`, `PI_SKIP_VERSION_CHECK=1` and `PI_TELEMETRY=0` are set as well. |
| **The gateway** | Pi's only way off the sandbox network: the routes in your backend's `Caddyfile`, each limited to the API paths needed to chat, and nothing else. pibox prints where it forwards at every launch. It holds your API keys; Pi only has placeholders. Other containers on the sandbox network (your model and MCP servers) can use its routes too. See [The gateway](#the-gateway). |
| **Data sent to cloud providers** | When Pi uses a cloud model, every request carries the whole conversation so far: your messages, every file Pi has read and every command's output. Switching from a local model to a cloud one mid-session sends everything from before the switch too. Keep projects that must stay on this machine on local models. |
| **Privileges** | Runs as your UID, all capabilities dropped, `no-new-privileges`, 512-process limit, throwaway tmpfs home. |

Anything Pi writes in the project can still run on the host later: `package.json` scripts, `Makefile`, `.envrc`, `.vscode/tasks.json`, a nested repo's `.git/hooks`. Commit before each session, and review the diff before you run anything it touched.

## Prerequisites

- **Linux:** Docker Engine with Compose v2. Commands assume your user can run `docker`. If it can't, prefix them with `sudo`, and set `PIBOX_DOCKER="sudo docker"` in `.env` for the launcher.
- **macOS:** Docker Desktop, on Apple silicon or Intel. See [macOS](#macos) for what differs.
- Something for Pi to talk to: an API key for a cloud provider, or a model server you run yourself (in Docker on the sandbox network, natively on this machine, or on another machine). Optionally, MCP servers for extra tools. pibox doesn't start or stop any of them.

### macOS

pibox runs the same way on a Mac, with these differences:

- **No `sudo`.** Docker Desktop lets your user run `docker`; leave `PIBOX_DOCKER` unset.
- **The launcher needs nothing extra.** It runs on the bash 3.2 and BSD tools macOS ships with.
- **Model and MCP servers running on the Mac** (Ollama, LM Studio, llama.cpp with Metal, local_mcp) are reached through the gateway at `host.docker.internal`, and can stay listening on `127.0.0.1`. The Linux step of also listening on the `docker0` address doesn't apply. Docker on a Mac has no GPU access, so a local model runs natively there, not in Docker.
- **Projects must be in a folder Docker Desktop shares** (Settings → Resources → File sharing). `/Users` is shared by default.
- **Not yet verified on a Mac:** that the sandbox network blocks the internet, the Mac itself and the LAN the way it does on Linux. Docker Desktop runs containers in a Linux VM, so the network's isolation applies inside that VM. Run the macOS checks in [Verify the sandbox](#verify-the-sandbox) before you trust it, and report what you see.

## Sandbox network

Pi and its backends share one Docker network, created once outside compose so no project's `down` deletes it:

```bash
docker network create --internal \
  -o com.docker.network.bridge.inhibit_ipv4=true pibox-sandbox
```

- `--internal`: the bridge has no route off the host (no internet, no LAN).
- `inhibit_ipv4`: the host gets no address on the bridge. Without it, containers could reach any host service listening on `0.0.0.0` through the bridge's gateway address (verified 2026-10-30, Docker 29.9.2).

`bin/pibox` checks both properties on every launch and refuses to start if either is missing. On a Mac, run the same command; Docker Desktop creates the network in its Linux VM. To use another name, set `PIBOX_NETWORK` in `.env` (and in each backend's `.env`).

## Build

```bash
cp .env.example .env       # your settings; gitignored
docker compose build       # needs internet once: node and caddy images, apt, npm (from pi/package-lock.json)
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
- Project trust changes are spelled out: which projects would load their `.pi/` without asking, with a warning on any decision that covers more than one project, and on `defaultProjectTrust: "always"`. See [Project trust](#project-trust).

## Project trust

A project can carry its own Pi config in a `.pi/` folder: settings, extensions (code that runs in the sandbox), MCP servers and system prompt. Pi loads it only once you trust the project, asking at startup when it finds one. It saves your answer in `pi/agent/trust.json`, keyed by the project's path inside the sandbox.

That's why each project gets its own path, `/workspace/<hash>/<name>`, where the hash comes from the project's full path on your machine (the same one its session dir uses). If every project shared one path, trusting one would trust them all. The hash level also keeps Pi's "Trust parent folder" option safe: the parent is `/workspace/<hash>`, which holds only this project.

Trust decisions are part of Pi's config, so they go through [the review](#config-changes-need-your-approval) like everything else, and the review says plainly what a change would trust. Approve a decision for `/workspace` or `/`, or `defaultProjectTrust: "always"` in `settings.json`, only if you mean every project.

Context files (`AGENTS.md`) load whether or not a project is trusted. Treat a project's instructions as untrusted input either way.

## Configure a backend

Your backend is a directory describing everything Pi talks to:

| File | What | Default without it |
|---|---|---|
| `models.json` | Pi's model providers and models, mounted read-only at `/pi-agent/models.json`. | No models. |
| `Caddyfile` | The gateway's routes: what Pi can reach outside the sandbox network. | No routes. |
| `mcp.json` | MCP servers for extra tools, mounted read-only at `/pi-agent/mcp.json`. | No servers. |
| `instructions.md` | How to use those tools, appended to Pi's system prompt (`/pi-agent/APPEND_SYSTEM.md`, read-only). A project's own `.pi/APPEND_SYSTEM.md`, once you trust the project, replaces it. | Nothing appended. |

Start from the example, which has one of each kind of setup and a README explaining every field:

```bash
cp -R backend.example backend    # gitignored: it's yours
```

pibox uses `backend/` if it exists. Keep it there: it's pibox's description of what Pi talks to, separate from the services themselves, which run on their own. If you need it elsewhere, set `PIBOX_BACKEND_DIR` in `.env`. pibox refuses to run Pi on a project that contains or sits inside that directory. Any file missing from the backend falls back to the empty default.

Model and MCP servers are yours to run; pibox doesn't start or stop them. A server in Docker joins the sandbox network (`networks:` with `pibox-sandbox` as `external`), and Pi reaches it by container name. Anything else, such as a cloud API or a server running natively on this machine or on another one, goes through [the gateway](#the-gateway).

Your default model is a Pi setting: `defaultProvider` and `defaultModel` in `pi/agent/settings.json`, or `PIBOX_MODEL` in `.env` to override it. Per-model settings, such as compaction, go in `pi/agent/settings.json` too.

## The gateway

The sandbox network has no way out. The gateway is a [Caddy](https://caddyserver.com) container on both the sandbox network and an ordinary one, and it forwards exactly the routes in your backend's `Caddyfile`:

- **Each route has a path prefix** (`/anthropic`, `/openrouter`, `/host-llm`, ...). Pi's `models.json` points at `http://gateway:8080/<route>/...`.
- **Each route allows only the API paths needed to chat.** Pi can't use the rest of an upstream's API, such as telling a local Ollama to download a model.
- **API keys and tokens stay in `.env`.** Only the gateway container receives that file; a route uses a key as `{env.NAME}` and adds it on the way out. Pi's `models.json` and `mcp.json` hold placeholders or nothing.
- **Everything else gets a 403.** Every request, allowed or refused, is logged: `docker compose logs -f gateway`.
- **pibox shows you the routes.** At each launch it prints where the gateway forwards, and a reminder whenever a cloud provider is among them.

`pibox` restarts the gateway at launch when no other session is running, so edits to `.env` and the `Caddyfile` apply to your next session. It stops the gateway when the last session exits. The gateway isn't published on any host port.

`backend.example/Caddyfile` has commented-out routes for Anthropic, OpenRouter, a model server running natively on this machine, an MCP server running on this machine, and a model server elsewhere on your network. Uncomment what you use. For a server on this machine under Linux, it must listen on `0.0.0.0` (or the `docker0` address) rather than `127.0.0.1`. On a Mac, `127.0.0.1` works.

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

From this checkout. These call Docker Compose directly, which reads `.env` but mounts `pi/agent/` with no review; they don't change it. Run `pibox` once first, so the images are built.

```bash
# MCP servers reachable (want: each server in your mcp.json, with its tools)
PIBOX_MCP_CONFIG="$PWD/backend/mcp.json" docker compose run --rm pi mcp list
# The gateway refuses what no route allows (want: 403)
docker compose run --rm --entrypoint node pi -e "fetch('http://gateway:8080/anything').then(r=>console.log(r.status))"
docker compose stop gateway
# Internet blocked (want: blocked: EAI_AGAIN or similar, never LEAK)
docker compose run --rm --entrypoint node pi -e "fetch('https://pi.dev').then(()=>console.log('LEAK'),e=>console.log('blocked:',e.cause?.code))"
# No route out by IP either, bypassing DNS (want: blocked: ENETUNREACH or similar, never LEAK)
docker compose run --rm --entrypoint node pi -e "fetch('http://1.1.1.1').then(()=>console.log('LEAK'),e=>console.log('blocked:',e.cause?.code))"
```

The host checks differ by platform. Each needs a listener on all interfaces first, in another terminal: `python3 -m http.server 8999 --bind 0.0.0.0`.

```bash
# Linux: the host has no address on the sandbox bridge (want: no output)
id="$(docker network inspect pibox-sandbox -f '{{.Id}}')"
ip -4 -o addr show "br-${id:0:12}"
# Linux: the host's other addresses unroutable (want: blocked for each, never HOST REACHABLE)
docker compose run --rm --entrypoint node pi -e "for (const h of process.argv.slice(1)) fetch('http://'+h+':8999/',{signal:AbortSignal.timeout(5000)}).then(()=>console.log(h,'HOST REACHABLE'),e=>console.log(h,'blocked:',e.cause?.code ?? e.name))" 172.17.0.1 "$(hostname -I | awk '{print $1}')"

# macOS: the Mac unreachable, by Docker Desktop's names and by its LAN address
# (want: blocked for each, never HOST REACHABLE)
docker compose run --rm --entrypoint node pi -e "for (const h of process.argv.slice(1)) fetch('http://'+h+':8999/',{signal:AbortSignal.timeout(5000)}).then(()=>console.log(h,'HOST REACHABLE'),e=>console.log(h,'blocked:',e.cause?.code ?? e.name))" host.docker.internal gateway.docker.internal "$(ipconfig getifaddr en0)"
```

On either platform, `docker compose stop gateway` afterwards.

## Updating pibox

To pick up a new version of pibox:

```bash
git pull
git diff HEAD@{1} -- .env.example backend.example pi/agent.example   # settings or examples that changed
docker compose build
```

Your own files (`.env`, `backend/`, `pi/agent/`, `pi/sessions/`) are gitignored, so `git pull` never touches them. If `.env.example` or `backend.example/` gained something you want, copy it over by hand. `docker compose build` rebuilds the Pi and gateway images if their pinned versions changed, and does nothing if they didn't. A session that's running keeps the old images until you restart it.

## Dependencies

Supply-chain rules are in `AGENTS.md`: releases at least 14 days old, exact pins, `npm ci` from the lockfile, install scripts off (`pi/.npmrc`, plus `--ignore-scripts` in the Dockerfile).

| Component | Pinned in | Version | Released |
|---|---|---|---|
| Pi | `pi/package.json`, `pi/package-lock.json` | `@earendil-works/pi-coding-agent@1.5.0` | 2026-11-02: an approved exception, see below |
| Node (Pi's base image) | `pi/Dockerfile` | `node:24.22.2-trixie-slim`, by digest | 2026-10-27; the image digest 2026-11-05 |
| Caddy (the gateway) | `gateway/Dockerfile` | `caddy:2.11.7-alpine`, by digest | 2026-10-03; the image digest 2026-10-30 |
| Debian packages in the Pi image (`git`, `ripgrep`, `fd-find`) | not pinned | whatever Debian 13 ships at build time | |

- **Pi 1.5.0** is an **approved exception** to the 14-day rule: 1.4.0 pins `undici` and `minimatch` versions with open advisories (1 high, 2 moderate), and 1.5.0 audits clean. The lock was resolved with `--before=2026-11-03`. Besides Pi's own `@earendil-works/*` 1.5.0 packages, these came in under 14 days old, required by 1.5.0's pins and ranges: `@aws-sdk/*` and `@smithy/*` (Bedrock provider, 2026-10-28 to 10-30), `minimatch@11.0.3` and `@isaacs/nonrecursive-glob-match@1.0.3` (10-28), `@types/node@26.6.6` (10-28), `bowser@2.15.0` (10-26), `tslib@2.9.1` (10-30), `ws@8.22.1` (10-31). Two packages have install scripts (`@google/genai`, `protobufjs`); they don't run.
- **Node's image digest** is a rebuild of 24.22.2 with Debian updates, published 10 days before it was pinned; local_mcp pins the same digest.
- **Debian packages** come from Debian stable's archive, which only takes security and bug fixes, so they aren't pinned. A rebuild picks up Debian's latest fixes.

Waiting for the 14-day cutoff:

- **Node 24.22.3** (2026-11-10), a security release: HTTP/2, the TLS server and TLS session resumption. Pi only speaks plain HTTP/1.1 to containers on the sandbox network, so it waits. Bump on or after 2026-11-24.
- **Caddy 2.11.8 and 2.11.9** (2026-11-04 and 11-05): PHP, FastCGI and file-server fixes the gateway doesn't use. Bump to 2.11.9 on or after 2026-11-19.

## Updating dependencies

Versions only move deliberately. For each bump:

1. **Find the newest release at least 14 days old**, and note its release date:
   - Pi: `npm view @earendil-works/pi-coding-agent time --json`
   - Node: [nodejs.org/dist/index.json](https://nodejs.org/dist/index.json) (the `security` field flags security releases)
   - Caddy: [the GitHub releases](https://github.com/caddyserver/caddy/releases)
2. **For a security release under 14 days old, read its notes** and decide whether the fix affects how pibox uses that component. If it does, bump now and record the exception here with the reason, as with Pi 1.5.0. If it doesn't, list it under "Waiting for the 14-day cutoff" with the date it qualifies.
3. **Make the change** (below for each component), then **bump the image tag** in `docker-compose.yml` (`pibox-pi:<pi version>-<n>`, `pibox-gateway:<caddy version>-<n>`; raise `<n>` for a change that keeps the version), so `docker image ls` shows what you're running.
4. **Rebuild and check**: `docker compose build`, then the commands in [Verify the sandbox](#verify-the-sandbox), and a short real session.
5. **Record it**: the release dates in the Dockerfile's pin comment and in the table above.

**Pi.** Change the version in `pi/package.json`, then regenerate the lockfile with a cutoff 14 days back. The cutoff makes npm pick only versions published before it, except where Pi's own pins force something newer; list those under the exception if there are any. Run it in the same Node image the Dockerfile uses, so the lockfile matches:

```bash
docker run --rm -u "$(id -u):$(id -g)" -e HOME=/tmp -v "$PWD/pi:/w" -w /w \
  node:24.22.2-trixie-slim npm install --package-lock-only --ignore-scripts --before=YYYY-MM-DD
docker run --rm -u "$(id -u):$(id -g)" -e HOME=/tmp -v "$PWD/pi:/w" -w /w \
  node:24.22.2-trixie-slim npm audit
git diff pi/package-lock.json    # review what moved
```

Before accepting a new package with an install script, check it with `npm view <pkg> scripts`: scripts never run here, so a package that needs one would install cleanly and then fail. If a backend indexes Pi's docs, refresh them from the new image too (`/opt/pi/node_modules/@earendil-works/pi-coding-agent/{README.md,docs}`).

**Node or Caddy (a base image).** Pin the exact version tag and its digest. The digest is the multi-arch index, so the same pin works on Intel and Apple silicon:

```bash
docker buildx imagetools inspect node:24.X.Y-trixie-slim | grep -m1 Digest
docker buildx imagetools inspect caddy:2.X.Y-alpine | grep -m1 Digest
```

Put `<tag>@<digest>` on the `FROM` line. The date the digest was published is under the tag on Docker Hub ([node](https://hub.docker.com/_/node/tags), [caddy](https://hub.docker.com/_/caddy/tags)). Official images are rebuilt with OS updates, so a tag's digest can be newer than its release; note both dates. For Node, also update the image in the lockfile commands above and `.tool-versions`.

## Using it with concord

[concord](../concord) launches pi with a pinned model behind a local enforcement proxy. pibox is meant to work as a Linux sandbox for it, but that isn't wired yet. What's missing:

- A way for the sandboxed pi to reach concord's proxy. Concord's proxy listens on host loopback, which the sandbox network can't reach by design. The likely answer is a Unix socket mounted into the container.
- Extra mounts for concord's generated extension and per-session config dir (including the targets of its symlinks).
- A non-TTY mode with a clean stdout for `pi --mode rpc` / `--mode json`.

## Layout

| Path | What |
|---|---|
| `bin/pibox` | The launcher: checks the project, the backend and the network, starts the gateway and Pi, and reviews Pi's config changes. |
| `docker-compose.yml` | The `pi` and `gateway` services and their networks. |
| `.env.example` | Settings and API keys; copy to `.env` (gitignored). |
| `backend.example/` | An example backend with one of each kind of setup, and a README explaining every field. Copy to `backend/` (gitignored). |
| `gateway/` | The gateway image (pinned Caddy) and its default config, which has no routes. |
| `pi/Dockerfile`, `pi/package*.json`, `pi/.npmrc` | The Pi image and its pinned dependency tree. |
| `pi/AGENTS.md` | Shared instructions for working in the sandbox, mounted read-only at `/AGENTS.md`. |
| `pi/agent.example/` | The starting point for your `pi/agent/`, with a README explaining each file. |
| `pi/defaults/` | Empty `models.json`, `mcp.json` and `instructions.md`, used for whatever your backend doesn't provide. |
| `pi/agent/` | Your Pi config (gitignored). |
| `pi/agent.prev/`, `pi/pending/`, `pi/unapplied/` | The config before your last approval, working copies of running or unreviewed sessions, and changes pibox didn't apply (all gitignored). |
| `pi/sessions/` | Per-project session transcripts (gitignored). |
