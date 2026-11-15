# Your backend

A backend is everything Pi talks to: the models it can use, the MCP servers
that give it extra tools, and the gateway routes that let it reach anything
outside the sandbox. This directory is an example with one of each kind of
setup. Copy it, keep what you use, delete the rest:

```bash
cp -R backend.example backend      # backend/ is gitignored: it's yours
```

pibox uses `backend/` automatically. It describes what Pi talks to; the model
and MCP servers themselves run on their own, wherever they live. (To keep your
backend elsewhere, set `PIBOX_BACKEND_DIR` in `.env` to that directory.) Any file missing from it falls back to
pibox's empty default, so a backend can be as small as one `models.json`.

| File | What Pi gets from it |
|---|---|
| `models.json` | The models in Pi's `/model` picker, and where each one is served. |
| `Caddyfile` | The gateway's routes: which outside services Pi can reach, and with which API keys. |
| `mcp.json` | MCP servers: extra tools such as docs lookup. |
| `instructions.md` | Text appended to Pi's system prompt, usually how to use the MCP tools. |

All four are mounted read-only, so Pi can't change its own models, routes or
tools. Changes you make apply to your next session.

## How Pi reaches a model

Pi runs on the sandbox network, which has no route to the internet, your LAN
or this machine. There are two ways a model can be reachable from there:

1. **On the sandbox network itself**: a model server running in Docker and
   attached to the network (`networks:` in its compose file, with
   `pibox-sandbox` as `external`). Pi reaches it directly by container name,
   e.g. `http://llama:8080/v1`. No gateway involved.
2. **Through the gateway**: everything else, meaning cloud APIs, a model
   server running natively on this machine (Ollama, LM Studio, llama.cpp with
   Metal on a Mac), or one on another machine. Pi sends its requests to
   `http://gateway:8080/<route>/...`, and the gateway forwards only the routes
   your `Caddyfile` defines.

The model servers themselves are yours to run. pibox doesn't start or stop
them.

## Data sent to cloud providers

When Pi uses a cloud model, every request carries **the whole conversation so
far**: your messages, every file Pi has read, and every command's output. If
you switch to a cloud model partway through a session, everything from the
local part of the session goes too. Keep projects whose contents must stay on
this machine on local models only.

## models.json

Pi's model list. JSON doesn't allow comments, so each provider in the example
is explained here. Delete the providers you don't use: every provider with a
key shows up in `/model`, and picking one that isn't running just fails.

**`local`: a model server on the sandbox network** (llama.cpp, vLLM, Ollama in
Docker, anything OpenAI-compatible).

| Field | Meaning |
|---|---|
| `baseUrl` | The server's address as Pi sees it: container name and port, ending in `/v1`. |
| `api` | `openai-completions` for any OpenAI-compatible server. |
| `apiKey` | Any text. Local servers usually ignore it, but Pi lists a model only if it has a key. |
| `models[].id` | The model name the server expects (`GET /v1/models` on the server lists them). |
| `models[].contextWindow` | The context size the server was started with, in tokens. Pi compacts the conversation before reaching it. |
| `models[].maxTokens` | Longest reply to ask for. |
| `models[].reasoning` | `true` if the model thinks before answering (a "thinking" variant). |

The provider name (`local`) is yours to choose; models appear in `/model` as
`local/<id>`.

**`host-llm`: a model server running natively on this machine**, through the
gateway's `host-llm` route. Same fields as `local`; only the `baseUrl`
differs. Uncomment the `host-llm` route in `Caddyfile` and set its port. A
server on another machine works the same way with the `lan-llm` route.

**`anthropic`: Claude.** `anthropic` is one of Pi's built-in providers, so it
needs only a new `baseUrl` (the gateway) and a placeholder `apiKey`; Pi
already knows Claude's models. Then:

1. Put your key in pibox's `.env`: `ANTHROPIC_API_KEY=...`.
2. Uncomment the `anthropic` route in `Caddyfile`.

**`openrouter`: OpenRouter**, also built in. Same steps, with
`OPENROUTER_API_KEY` and the `openrouter` route. Through the gateway, Pi lists
every OpenRouter model, not only those your key allows.

To start sessions on a particular model, set `defaultModel` (and
`defaultProvider`) in `pi/agent/settings.json`, or `PIBOX_MODEL` in `.env`.
Pi's own `docs/models.md` has every field.

## Caddyfile

The gateway's routes. Every route in the example is commented out; uncomment
the ones you use. Each route:

- answers on a path prefix (`/anthropic`, `/openrouter`, ...) that matches a
  `baseUrl` in `models.json`;
- allows only the API paths Pi needs to chat, so Pi can't use the rest of the
  upstream's API (for example, telling a local Ollama to download a model);
- adds the real API key from `.env` on the way out. Any `NAME=value` in
  pibox's `.env` is available to a route as `{env.NAME}`.

Anything else gets a 403. Every request, allowed or refused, is logged:

```bash
docker compose logs -f gateway    # from the pibox checkout
```

A request you expected to work that shows up as a 403 means a route's path
list is missing something; the log shows the exact path.

When pibox starts, it prints where the gateway forwards to. If that list
surprises you, check this file.

## mcp.json

MCP servers give Pi extra tools. Like model servers, they're reached either
directly on the sandbox network or through a gateway route.

**An MCP server running outside the sandbox network** (on this machine, or
another one), especially one that needs a token, goes through the gateway:
uncomment the `host-mcp` route in `Caddyfile`, put the token in pibox's `.env`
(`MCP_TOKEN=...`), and point `url` at `http://gateway:8080/host-mcp/<path>`.
The gateway adds the token and sets a Host header the server accepts, so the
token never reaches Pi. On Linux, the server has to listen on the host's
`docker0` address as well as `127.0.0.1`, since containers can't reach the
host's loopback. That address is what `host.docker.internal` resolves to inside
the gateway. It's Docker's choice, usually `172.17.0.1`; check yours with
`ip -4 addr show docker0`.

| Field | Meaning |
|---|---|
| `url` | The server's MCP endpoint, by container name. |
| `exposure` | `direct`: Pi sees each tool individually. See Pi's `docs/mcp.md` for the alternatives. |
| `description` | What the server is for, shown to Pi. |

Pi expands `${VAR}` only in `env` and `headers`, not in `url`. `/mcp`
toggles inside Pi won't save, because the file is read-only; edit it here
instead.

An MCP server that can store things (notes, memory) carries what Pi saves in
one project into every other project, with no review. Read-only tools, like
docs lookup, don't.

## instructions.md

Appended to Pi's system prompt in every project. Use it to tell Pi when and
how to use your MCP tools. A project's own `.pi/APPEND_SYSTEM.md`, once you
trust the project, replaces this file rather than adding to it.
