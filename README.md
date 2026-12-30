# pibox

Runs the [Pi](https://pi.dev) coding agent in a Docker sandbox. Pi can reach only the models and tools you configure: local models, model servers on your network, or cloud APIs such as Claude.

Pi has no approval prompts by design. The sandbox is what limits it, and [What Pi can access](#what-pi-can-access) lists everything it can reach.

## Quick start

1. **Install Docker.** Linux: Docker Engine with Compose v2. macOS: Docker Desktop (see [macOS](#macos)).
2. **Create the [sandbox network](#sandbox-network)** (once):
   ```bash
   docker network create --internal \
     -o com.docker.network.bridge.inhibit_ipv4=true pibox-sandbox
   ```
3. **Build** (needs internet once):
   ```bash
   cp .env.example .env
   docker compose build
   ```
4. **Set up your [backend](#configure-a-backend)**, meaning what Pi talks to:
   ```bash
   cp -R backend.example backend
   ```
   Then follow `backend/README.md`: keep the providers you use, and put API keys in `.env`.
5. **Choose the model sessions start on:**
   ```bash
   cp -R pi/agent.example pi/agent    # skip if pi/agent/ already exists
   ```
   Set `defaultProvider` and `defaultModel` in `pi/agent/settings.json`. Without them, Pi picks a model itself, and with a cloud provider configured that's the provider's top model (for Anthropic, Claude Opus).
6. **Install the launcher:**
   ```bash
   ln -s "$PWD/bin/pibox" ~/.local/bin/pibox
   ```
7. **Run it** on a project (it must be a git repo):
   ```bash
   pibox ~/path/to/project
   ```

On Linux, if your user can't run `docker`, use `sudo docker ...` above and set `PIBOX_DOCKER="sudo docker"` in `.env`.

Your files (`.env`, `backend/`, `pi/agent/`, `pi/sessions/`) are gitignored, so `git pull` never touches them.

## What Pi can access

| | |
|---|---|
| **Your project** | Read-write: the folder you launch on, and nothing else. |
| **Secret files** | Hidden. Untracked files named like secrets (`.env`, keys, credentials) look empty to Pi and it can't change them. See [Hidden secret files](#hidden-secret-files). |
| **The project's `.git`** | Read-only. Pi can run `git diff` and `git log`, but can't commit or plant hooks. |
| **Pi's config** | A copy of `pi/agent/`. Changes are kept only if you [approve them](#config-changes-need-your-approval) at exit. |
| **Models, tools, routes** | What your backend lists, read-only, so Pi can't repoint itself. |
| **Network** | The sandbox network only: no internet, no LAN, no host. The way out is the [gateway](#the-gateway). |
| **Web** | Off unless your backend's `Caddyfile` turns it on: then search queries (through a SearXNG container) and reading pages from the documentation sites listed there. Nothing else on the internet. See [Web search](#web-search). |
| **API keys** | In `.env`, given only to the gateway. Pi never sees them. |
| **Browser** | If your backend's `mcp.json` lists it: a headless Chromium inside the container, so it reaches only what Pi can (the project's servers on `localhost`, the sandbox network). See [Browser](#browser). |
| **Project toolchains** | The language versions the project declares, installed outside the sandbox and mounted read-only. See [Project toolchains](#project-toolchains). |
| **Subagents** | Extra `pi` processes in the same container, with the same access as your session. Each uses the model its agent file names, which may be a different provider from your session's. See [Subagents](#subagents). |
| **Privileges** | Your user ID, no capabilities, `no-new-privileges`, 512 processes, a throwaway home dir. |

> **Cloud models see everything in the session.** Each request carries the whole conversation: your messages, every file Pi has read, every command's output, and everything from before a switch from a local model. Keep projects that must stay on this machine on local models.

> **Files Pi writes can run on your machine later**: `package.json` scripts, a `Makefile`, `.envrc`, `.vscode/tasks.json`. Commit before each session, and review the diff before running anything Pi touched.

## Running pibox

```bash
pibox                                  # the current directory
pibox ~/path/to/project                # another project
pibox . --model anthropic/claude-haiku-5-5   # extra arguments go to Pi
```

- **At launch,** pibox prints your backend, everywhere the gateway forwards to, and, with [web search](#web-search) on, the sites Pi can read.
- **Switch models** inside Pi with `/model`.
- **Sessions** are kept per project in `pi/sessions/`, so `/resume` shows only that project's.
- **pibox refuses to run on** `/`, `/home`, `/Users`, your home dir, a path containing `:`, and any folder that overlaps the pibox checkout or your backend.

## Hidden secret files

At launch, pibox looks for files and folders in the project whose names look like secrets. If git doesn't track one, pibox puts an empty, read-only file or folder over it inside the sandbox. The launch output lists every one it hid. Your real files on the host don't change, and the project's own commands still see them when you run them outside pibox.

**What gets hidden** (names match without regard to case):

| | |
|---|---|
| **Files** | `.env`, `.env.*`, `*.env`, `.envrc`, `.npmrc`, `.pypirc`, `.netrc`, `.git-credentials`, `*.pem`, `*.key`, `*.p12`, `*.pfx`, `*.jks`, `*.keystore`, `id_rsa*`, `id_dsa*`, `id_ecdsa*`, `id_ed25519*`, `credentials.json`, `service-account*.json`, `*.tfvars`, `*.tfstate`, `*.tfstate.*` |
| **Folders** | `.aws`, `.ssh`, `.gnupg`, `.docker`, `secrets`, `.secrets` |

**Add your own** in `.env`, separated by spaces. A trailing `/` means a folder. Patterns match names, not paths.
```bash
PIBOX_HIDE="*.secret local-config.yml vault/"
```

**Inside the sandbox,** a hidden file reads as empty. Pi can't write to it, move it or delete it, and a link to it reads as empty too. Pi is told that these files are hidden on purpose.

**What it doesn't cover:**
- **Files git tracks stay visible.** They're in the history, which Pi can read with `git log` and `git show`. If you've ever committed a secret, it's there whether or not the file still exists. A folder such as `secrets/` that git partly tracks has only its untracked files hidden.
- **Only files there at launch are hidden.** A `.env` you create while Pi runs is visible to it until the next launch.
- **Names, not contents.** A secret in a file whose name isn't on the list, such as `config/local.yml`, stays visible. Add it to `PIBOX_HIDE`.
- **Dependency folders aren't searched:** `node_modules`, `.venv`, `venv`, `site-packages`. Packages ship test keys and CA bundles there, and hiding them would break builds.
- **Symlinks aren't hidden, but they can't reach the host.** In the sandbox a link resolves inside the container: a link to a host path such as `~/.aws` points to nothing, and a link to another project file shows that file, unless it's hidden too.
- **Commands that need a hidden file fail in the sandbox.** For example, tests that load `.env` at startup. There's no network to use the secrets on anyway, so give those commands test values, or run them outside pibox.

Pi reads instructions from three `AGENTS.md` files, in order:

1. `pi/agent/AGENTS.md`: your personal preferences.
2. `pi/AGENTS.md`: shared instructions for working in the sandbox.
3. The project's own `AGENTS.md`, if it has one.

## Subagents

Pi can hand a task to a **subagent**: a separate `pi` process with its own context window, its own instructions, and optionally its own model and a narrower set of tools. Only its final answer comes back to your session. Use it to keep long searches out of your main context, or to run file-reading on a cheap local model while your session runs on a bigger one.

**Turn it on.** New configs have it already. For an existing `pi/agent/`, add this to `pi/agent/settings.json`, and copy `pi/agent.example/agents/` and `pi/agent.example/prompts/` into `pi/agent/`:
```json
"extensions": ["/opt/pibox/extensions/subagent"]
```

**Use it** by asking: "use scout to find where sessions are saved", "run two scouts in parallel: one on the gateway, one on the launcher". Or start a chain with a prompt: `/implement <task>` (scout → planner → worker), `/scout-and-plan <task>`, `/implement-and-review <task>`. `Ctrl+O` expands a subagent's output.

**See your agents.** At startup pibox lists them in one line. `/agents` shows what each does, its model and its tools. The model gets the same list in its system prompt, so it can delegate without being told which agents exist. Prompts such as `/implement` aren't agents: they're prompt templates (`pi/agent/prompts/`) that tell Pi which agents to run. Keep only the agents you use, and delete the prompts that name the others.

**Agents** are Markdown files in `pi/agent/agents/`:
```markdown
---
name: scout
description: Reads code and returns a short summary   # how Pi decides when to use it
tools: read, grep, find, ls, bash                     # optional; omit for the default tools
model: host-llm/your-model-id                         # optional; omit to use your session's model
---
The agent's instructions (added to its system prompt).
```
`model` is `<provider>/<id>`, as `/model` lists it. The samples set none.

**What a subagent can access:**
- **The same sandbox as your session.** It runs in the same container: the same project, network, gateway routes and MCP servers. Nothing new.
- **Its model's provider sees what the subagent sees.** A subagent on a cloud model sends its task, and every file it reads, to that provider, even if your session is on a local model. A subagent on a local model keeps those on your machine or network; only its final answer goes back into your session, and from there to your session's model.
- **Only your own agents run.** Pi's extension can also run agents from a project's `.pi/agents/`. pibox blocks that, because a repo's agent file could name a cloud model and send the repo's code there.
- **No nesting.** A subagent can't start subagents.
- **Its instructions:** its agent file and the project's `AGENTS.md`. Not `pi/AGENTS.md`, which is written for the main session (editing, running tests), so put anything a subagent needs in its agent file.
- **Up to 4 at a time** (8 per parallel request). A local model server with fewer slots queues the rest.

The tool is Pi's own example extension, shipped in the pinned Pi package, loaded through a short pibox wrapper (`pi/extensions/subagent/index.ts`) that adds the last three limits. Both are in the image, read-only, so Pi can't change them. Agent files and prompts are in `pi/agent/`, so changes to them go through the [exit review](#config-changes-need-your-approval).

## Browser

Pi can open a project's own web pages in a headless Chromium, to check that a dev server it started works: navigate, read the page, click, fill forms, and read console messages and network requests.

**Turn it on** with the `browser` server in `backend.example/mcp.json`. Chromium and the server (Microsoft's [Playwright MCP](https://github.com/microsoft/playwright-mcp)) are already in the image.

**How it works:**
- **It runs inside the Pi container,** so `http://localhost:<port>` reaches the servers Pi starts there. Start each service in the background, on its own port, and the browser can visit all of them.
- **It reads pages as text** (an accessibility snapshot: elements, roles, labels), so it works with models that can't see images. Screenshots are hidden until your model handles images: remove the `toolExposure` line, and set `--image-responses` to `allow`.
- **Its tools load on demand** (`"exposure": "deferred"`). Pi sees one line about the server until it needs the browser, which keeps about 25 tool definitions out of every request.
- **A fresh profile each session** (`--isolated`): no saved cookies or logins.

**What it can't do:**
- **Reach the internet.** It has the same network as Pi, so a page that loads data from a cloud API (a hosted CMS, auth, analytics) won't get it. It suits self-contained projects: a local server with local data.
- **Run Chromium's own sandbox** (`--no-sandbox`). That sandbox needs privileges the container drops on purpose; the container is the boundary.

Subagents don't get the browser: their `tools:` line doesn't name it.

## Web search

Pi can search the web and read documentation pages, to check what its training data may have wrong: the current version of a language, a new or changed API, a deprecation. It's off until you turn it on.

**What Pi gets:**
- **`web_search`**: up to 10 results per search, each with a title, URL and snippet. Search goes through [SearXNG](https://docs.searxng.org), a metasearch engine pibox runs in its own container, which asks DuckDuckGo, Brave, Startpage and a few others (the list is in `searxng/settings.yml`). No account or API key.
- **`web_fetch`**: the text of a page, but only on the documentation sites you list. Results from those sites are marked as readable, and links in pages it reads lead only to listed sites. For anything else, Pi has the search snippet.

**Turn it on:**
1. In your backend's `Caddyfile`, uncomment the **Web search** route, and the `import doc_site` lines for the sites Pi may read (see `backend.example/Caddyfile`). Each line is one site, by its exact host name.
2. For an existing `pi/agent/`, add the extension to `pi/agent/settings.json` (new configs have it):
   ```json
   "extensions": ["/opt/pibox/extensions/subagent", "/opt/pibox/extensions/web"]
   ```
3. Rebuild (`docker compose build`) and start pibox. It starts SearXNG with the gateway and prints the sites Pi can read.

Either part works alone: search without readable sites (snippets only), or readable sites without search (Pi reads pages it knows the URL of).

**How it works:**
- **Everything goes through the gateway,** which forwards only two things: `GET /search` to SearXNG, and `GET`/`HEAD` under `/fetch/<site>/` to `https://<site>/` for each listed site. Anything else gets a 403.
- **Pi can't reach SearXNG directly.** SearXNG isn't on the sandbox network, only on the gateway's, and its other endpoints (one of which fetches any URL) aren't forwarded.
- **The gateway doesn't follow redirects.** It passes them back, and `web_fetch` follows one only to another listed site, so a redirect can't lead anywhere unlisted.
- **No keys, no cookies.** SearXNG gets no `.env`, and requests to doc sites carry no credentials.
- **Logged.** Every query and page is in `docker compose logs gateway`.
- **Sized for local models.** Pages come back as plain text (headings, lists, code blocks), about 4,000 tokens at a time; Pi reads on with an offset.
- **Subagents don't get it** unless their `tools:` line names `web_search` or `web_fetch`. The `worker` agent, which has no `tools:` line, doesn't get it either.

**What it changes about the sandbox:**
- **Search queries leave your machine.** They go to the search engines SearXNG asks, which see them as they would any search. Pi is told never to put project code or secrets in a query, but that's an instruction, not a guarantee: a confused model, or a prompt injection, could. Only search engines would see it.
- **Page requests go to the sites you list.** A URL could carry data the same way, but only to those sites' own logs. Choose sites you'd trust with that, and prefer official documentation.
- **Web text can carry prompt injection:** instructions written for the model, in a snippet or a page. Pi is told to treat results as information only, and the limits above leave injected instructions nowhere new to send your data. Sites with user-written content (GitHub, Stack Overflow, a whole `readthedocs.io`) bring more of it; list specific `readthedocs` subdomains rather than the whole domain.

**What it can't do:** reach any site you haven't listed, run a page's JavaScript (pages built in the browser come back mostly empty; the [browser](#browser) can't help, since it has no internet), or log in anywhere.

## Project toolchains

pibox gives Pi the language versions a project declares: say Ruby 3.4 for one project and Node 22 for another. There's nothing to set up. Declare the versions, commit, and run `pibox`.

**Declare them** in any of the files [mise](https://mise.jdx.dev) reads: `.tool-versions` (as asdf uses), `mise.toml` (its `[tools]`), `.node-version`, `.nvmrc`, `.python-version` or `.ruby-version`. A project with none of these just gets the image's Node and Python.

**How it works:**
1. At launch, pibox reads those files from the project folder, gitignored ones included, so a personal `.tool-versions` counts.
2. A separate installer container (`tools/`) runs `mise install` for them into a Docker volume, `pibox-tools`. It has internet access; Pi never does. A version downloads once, and later launches reuse it.
3. Pi's container mounts the volume read-only, and the tools come first on `PATH` for Pi's bash commands. Pi itself, its MCP servers and its subagents keep the image's Node.

**What keeps it safe:**
- **You keep the versions right.** Pi can edit the version files too, and the next launch installs what they say. The limits below keep that low-risk.
- **The installer never sees your project,** only the version files (regular files, never symlinks), so nothing in the project can leave through it.
- **Only verified, prebuilt downloads:** mise's core tools (Ruby, Python, Node, Go, Rust, Java and more) and the curated aqua registry. Every other backend is off: those that run plugin scripts, build packages or fetch arbitrary URLs, and `github:`, which downloads any repo's releases. Nothing is compiled: the installer has no compilers, so a version without a prebuilt build fails to install. mise ignores a `mise.toml`'s `[env]`, `[tasks]`, hooks and `[settings]` (safe mode).
- **Releases less than 14 days old are skipped,** as for pibox's own dependencies. Pin a version that's at least that old.

**What it doesn't do: install a project's dependencies** (gems, npm or pip packages, Go modules). Pi gets the language, not the libraries:
- **Node:** run `npm install` (or your package manager) on the host, and Pi uses `node_modules` from the project folder. Pi's Node now matches the project's, so native modules built on the host load.
- **Ruby and Python:** Pi can run scripts and the standard library, but not tests or servers that need gems or packages.
- **Go and Rust:** builds work if the project vendors its dependencies (`go mod vendor`, `cargo vendor`).

**If installing fails** (no internet, a version that's too new or has no prebuilt build), pibox says so and starts Pi without those tools. To start over, `docker volume rm pibox-tools`.

## Configure a backend

Your backend is the directory `backend/` (or `PIBOX_BACKEND_DIR` in `.env`). `backend/README.md` explains every field.

| File | What it sets | If missing |
|---|---|---|
| `models.json` | The models in Pi's `/model` picker | No models |
| `Caddyfile` | The [gateway's](#the-gateway) routes: what Pi can reach outside the sandbox | No routes |
| `mcp.json` | MCP servers, for extra tools | No servers |
| `instructions.md` | How to use those tools, added to Pi's system prompt | Nothing added |

**How Pi reaches a server:**
- **A server in Docker** joins the sandbox network (`pibox-sandbox`, as an `external` network in its compose file). Pi reaches it directly, by container name.
- **Anything else** (a cloud API, a server running natively on this machine, one on another machine) goes through the gateway.

pibox doesn't start or stop your model or MCP servers; run them yourself.

## The gateway

A [Caddy](https://caddyserver.com) container, and Pi's only way off the sandbox network.

- **It forwards only the routes in your `Caddyfile`.** Each route has a path prefix (`/anthropic`, `/host-llm`, ...) and allows only the API paths Pi needs.
- **It adds API keys and tokens on the way out,** from `.env` (`{env.NAME}` in the `Caddyfile`).
- **Everything else is refused (403),** and every request is logged: `docker compose logs -f gateway`.
- **pibox restarts it** at launch when no other session is running, so your edits apply, and stops it after the last session.

For a server running on this machine:
- **Linux:** it must also listen on the `docker0` address (find it with `ip -4 addr show docker0`), because containers can't reach `127.0.0.1`.
- **macOS:** `127.0.0.1` works.

For a server on another machine, use its IP address in the route, and give that machine a DHCP reservation on your router so the address doesn't change. The gateway can't resolve mDNS names such as `myhost.local`, or names that are only in your `/etc/hosts`: mDNS doesn't reach Docker's networks, and Caddy does its own DNS.

## Config changes need your approval

Pi's config loads in every project. So a confused model, or a prompt injection in one project, could leave changes there that affect all your later sessions. pibox shows you those changes:

1. At launch, Pi gets a **copy** of `pi/agent/`.
2. When Pi exits, pibox **shows a diff** of anything that changed and asks `Keep these changes? [y/N]`. If nothing changed, you see nothing.
3. **Yes** keeps the changes (the old config is saved in `pi/agent.prev/`). **No** discards them.

Changes you asked for, such as `/settings`, `/login` or a skill you had Pi write, show up too, so you'll see them and answer yes. The review protects itself:

- **Escape sequences** are shown as text, so they can't hide lines.
- **Credentials** are reported as changed, never printed.
- **Symlinks and special files** are never applied. The session's changes go to `pi/unapplied/` instead.
- **A crashed session** gets reviewed at the next launch.
- **Changes to project trust** are spelled out (see below).

## Project trust

A project can include its own Pi config in a `.pi/` folder: settings, extensions, MCP servers. Pi loads it only if you trust the project.

- **Trust is per project.** Each project appears in the sandbox at its own path (`/workspace/<hash>/<name>`), and Pi saves trust by path. Even "Trust parent folder" covers only that project.
- **Trust changes go through the review,** which lists what would be trusted. Approve `/workspace`, `/` or `defaultProjectTrust: "always"` only if you mean every project.
- **`AGENTS.md` loads even in untrusted projects.** Treat a project's instructions as untrusted input.

## Sandbox network

The `docker network create` command in [Quick start](#quick-start) sets two options:

- **`--internal`:** no route off the host, so no internet and no LAN.
- **`inhibit_ipv4`:** the host gets no address on the network, so containers can't reach services on your machine.

pibox checks both at every launch and refuses to start if either is missing. To use a different network name, set `PIBOX_NETWORK` in `.env`, and in each backend service's config.

## macOS

pibox works the same on a Mac, except:

- **No `sudo`.** Leave `PIBOX_DOCKER` unset.
- **Local models run natively,** not in Docker, since Docker on a Mac has no GPU access. Ollama, LM Studio and similar servers are reached through the gateway at `host.docker.internal`, and can stay on `127.0.0.1`.
- **Projects must be in a folder Docker Desktop shares** (Settings → Resources → File sharing). `/Users` is shared by default.
- **The sandbox isn't verified on a Mac yet.** Docker Desktop runs containers in a Linux VM. Run the macOS checks in [Verify the sandbox](#verify-the-sandbox) before trusting it, and report what you see.

## Verify the sandbox

Run these from the pibox checkout, after `pibox` has run once.

These checks call Docker Compose directly, so they don't get the settings `pibox` passes it. Point Compose at your backend first. Otherwise the gateway starts with its built-in config, which has no routes: every request gets a 403 that mentions `backend.example/Caddyfile`.

```bash
export PIBOX_GATEWAY_CONFIG="$PWD/backend/Caddyfile" PIBOX_MCP_CONFIG="$PWD/backend/mcp.json"
```

If Docker needs sudo here, run each check as `sudo -E docker compose ...`, so these settings reach Compose.

```bash
# MCP servers reachable (want: each server, with its tools)
docker compose run --rm pi mcp list

# Unrouted requests refused (want: 403)
docker compose run --rm --entrypoint node pi -e "fetch('http://gateway:8700/anything').then(r=>console.log(r.status))"

# Internet blocked, by name and by IP (want: blocked, never LEAK)
docker compose run --rm --entrypoint node pi -e "fetch('https://pi.dev').then(()=>console.log('LEAK'),e=>console.log('blocked:',e.cause?.code))"
docker compose run --rm --entrypoint node pi -e "fetch('http://1.1.1.1').then(()=>console.log('LEAK'),e=>console.log('blocked:',e.cause?.code))"
```

**Host checks.** First start a listener in another terminal: `python3 -m http.server 8999 --bind 0.0.0.0`. Want: `blocked` for each, never `HOST REACHABLE`.

```bash
# Linux: no host address on the sandbox network (want: no output), then the host's addresses
id="$(docker network inspect pibox-sandbox -f '{{.Id}}')"; ip -4 -o addr show "br-${id:0:12}"
docker compose run --rm --entrypoint node pi -e "for (const h of process.argv.slice(1)) fetch('http://'+h+':8999/',{signal:AbortSignal.timeout(5000)}).then(()=>console.log(h,'HOST REACHABLE'),e=>console.log(h,'blocked:',e.cause?.code ?? e.name))" 172.17.0.1 "$(hostname -I | awk '{print $1}')"

# macOS: the Mac, by Docker Desktop's names and by its LAN address
docker compose run --rm --entrypoint node pi -e "for (const h of process.argv.slice(1)) fetch('http://'+h+':8999/',{signal:AbortSignal.timeout(5000)}).then(()=>console.log(h,'HOST REACHABLE'),e=>console.log(h,'blocked:',e.cause?.code ?? e.name))" host.docker.internal gateway.docker.internal "$(ipconfig getifaddr en0)"
```

**Web search checks,** if it's on. Start SearXNG first: `docker compose --profile search up -d searxng`. The last check assumes `docs.python.org` is one of your listed sites.

```bash
# SearXNG not reachable from Pi directly (want: blocked, never LEAK)
docker compose run --rm --entrypoint node pi -e "fetch('http://searxng:8080/').then(()=>console.log('LEAK'),e=>console.log('blocked:',e.cause?.code))"

# Only SearXNG's search is forwarded (want: 403 for image_proxy, 200 for search)
docker compose run --rm --entrypoint node pi -e "for (const p of ['/searxng/image_proxy?url=https://example.com/','/searxng/search?q=pibox&format=json']) fetch('http://gateway:8700'+p).then(r=>console.log(r.status,p))"

# Only listed sites, and only GET (want: 403 for example.com, 200 for docs.python.org, 403 for POST)
docker compose run --rm --entrypoint node pi -e "for (const [p,m] of [['/fetch/example.com/','GET'],['/fetch/docs.python.org/3/','GET'],['/fetch/docs.python.org/3/','POST']]) fetch('http://gateway:8700'+p,{method:m,redirect:'manual'}).then(r=>console.log(r.status,m,p))"
```

Afterwards: `docker compose --profile search stop gateway searxng`.

These checks call Docker Compose directly. They use `pi/agent/` without the exit review, but don't change it.

## Updating pibox

```bash
git pull
git diff HEAD@{1} -- .env.example backend.example pi/agent.example   # what's new in the examples
docker compose build
```

- **Your files are untouched.** Copy anything new from the examples by hand.
- **Running sessions** keep the old images until you restart them.

To update pibox's dependencies (Pi, Node, Caddy, SearXNG), see [MAINTAINING.md](MAINTAINING.md).

## Layout

| Path | What |
|---|---|
| `bin/pibox` | The launcher |
| `docker-compose.yml` | The `pi`, `gateway`, `tools` and `searxng` services |
| `.env.example` | Settings and API keys → copy to `.env` |
| `backend.example/` | An example backend, with every field explained → copy to `backend/` |
| `pi/agent.example/` | An example Pi config → copy to `pi/agent/` |
| `pi/AGENTS.md` | Shared instructions for Pi |
| `pi/extensions/` | pibox's extensions, built into the image: the [subagent](#subagents) tool and the [web](#web-search) tools |
| `searxng/` | SearXNG's settings, for [web search](#web-search) |
| `gateway/` | The gateway image, and its default config (no routes) |
| `pi/` | The Pi image and its pinned dependencies |
| `pi/defaults/` | Empty fallbacks for anything your backend leaves out |
| `pi/sessions/` | Session transcripts, per project |
| `pi/pending/`, `pi/unapplied/`, `pi/agent.prev/` | Config copies used by the review |
| [`MAINTAINING.md`](MAINTAINING.md) | Pinned versions, and how to update them |

## License

pibox is licensed under the [GNU General Public License, version 3](LICENSE) or (at your option) any later version (`GPL-3.0-or-later`). This covers pibox's own files only; Pi, Node, Caddy and other dependencies keep their own licenses.
