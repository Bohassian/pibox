# Your backend

Your backend tells Pi what it can talk to: models, MCP servers (extra tools), and the gateway routes that reach outside the sandbox. This example shows one of each. Copy it, keep what you use, and delete the rest:

```bash
cp -R backend.example backend      # gitignored: it's yours
```

| File | What it sets | If missing |
|---|---|---|
| `models.json` | The models in Pi's `/model` picker, and where each is served | No models |
| `Caddyfile` | The gateway's routes, and the API keys they add | No routes |
| `mcp.json` | MCP servers | No servers |
| `instructions.md` | Text added to Pi's system prompt | Nothing added |

- **All four are read-only to Pi,** so it can't change its own models, routes or tools.
- **Edits apply to your next session.**
- **To keep your backend elsewhere,** set `PIBOX_BACKEND_DIR` in `.env`.
- **pibox doesn't run your servers.** Start your model and MCP servers yourself.

## Before you start

> **Set a default model.** In `pi/agent/settings.json`, set `defaultProvider` and `defaultModel` to the model sessions should start on (or `PIBOX_MODEL` in `.env`). Without one, Pi picks a model itself. With a cloud provider configured, that's the provider's top model: for Anthropic, **Claude Opus**, which sends your session to the cloud and is the most expensive.

> **Cloud models see everything in the session.** Each request carries the whole conversation: your messages, every file Pi has read, every command's output, and everything from before a switch from a local model. Keep projects that must stay on this machine on local models.

## How Pi reaches a server

Pi runs on the sandbox network, which can't reach the internet, your LAN or this machine. So:

| Where the server runs | How Pi reaches it |
|---|---|
| **In Docker, on the sandbox network** (its compose file lists `pibox-sandbox` as an `external` network) | Directly, by container name, e.g. `http://llama:8700/v1` |
| **Anywhere else:** a cloud API, natively on this machine, another machine | Through the gateway: `http://gateway:8700/<route>/...` |

## models.json

JSON can't hold comments, so each provider in the example is explained here. **Delete the ones you don't use:** every provider with a key appears in `/model`, and picking one that isn't running just fails.

**`local`: a model server on the sandbox network** (llama.cpp, vLLM, Ollama in Docker: anything OpenAI-compatible)

| Field | Meaning |
|---|---|
| `baseUrl` | Container name and port, ending in `/v1` |
| `api` | `openai-completions` for any OpenAI-compatible server |
| `apiKey` | Any text. Pi lists a model only if it has a key; local servers ignore it. |
| `models[].id` | The model name the server expects (its `/v1/models` lists them) |
| `models[].contextWindow` | The server's context size, in tokens. Pi compacts before reaching it. |
| `models[].maxTokens` | The longest reply to ask for |
| `models[].reasoning` | `true` for a "thinking" model |

The provider name is yours to choose. Models appear in `/model` as `<provider>/<id>`.

**`host-llm`: a model server running natively on this machine** (Ollama, LM Studio, llama.cpp with Metal). Same fields as `local`, with a `baseUrl` through the gateway. Uncomment the `host-llm` route in `Caddyfile`, and set its port. A server on another machine works the same way, with the `lan-llm` route.

**`anthropic`: Claude.** It's built into Pi, so it needs only the gateway's `baseUrl` and a placeholder `apiKey`.
1. Put your key in pibox's `.env`: `ANTHROPIC_API_KEY=...`
2. Uncomment the `anthropic` route in `Caddyfile`.

**`openrouter`: OpenRouter.** The same steps, with `OPENROUTER_API_KEY` and the `openrouter` route. Through the gateway, Pi lists every OpenRouter model, not only those your key allows.

Pi's `docs/models.md` has every field.

## Caddyfile

The gateway's routes. In the example, every route is commented out; uncomment the ones you use. Each route:

- **answers on a path prefix** (`/anthropic`, `/host-llm`, ...) that matches a `baseUrl` in `models.json` or a `url` in `mcp.json`;
- **allows only the API paths Pi needs,** so Pi can't use the rest of an upstream's API (such as telling Ollama to download a model);
- **adds keys from pibox's `.env`:** any `NAME=value` there is available as `{env.NAME}`.

**Web search** has two parts, each optional. See pibox's README, "Web search", for what each one exposes:
- **The `searxng` route:** search. pibox starts its SearXNG container while this route is uncommented.
- **`import doc_site <host>` lines:** the sites Pi can read pages from with `web_fetch`, one line per site, by exact host name (`docs.python.org`; `www.example.com` and `example.com` are different sites). Prefer official documentation. Sites with user-written content (GitHub, Stack Overflow, all of `readthedocs.io`) bring more text written to steer the model; list specific `readthedocs` subdomains instead.

Anything else gets a 403. Every request is logged:

```bash
docker compose logs -f gateway    # from the pibox checkout
```

- **A 403 you didn't expect** means a route's path list is missing something. The log shows the exact path.
- **At launch,** pibox prints everywhere the gateway forwards to. If that surprises you, check this file.

**For a server on this machine, under Linux:** it must also listen on the `docker0` address, not just `127.0.0.1`, because containers can't reach the host's loopback. Find the address with `ip -4 addr show docker0` (usually `172.17.0.1`). On a Mac, `127.0.0.1` works.

## mcp.json

| Field | Meaning |
|---|---|
| `url` | The server's MCP endpoint: by container name, or through the gateway |
| `command`, `args` | Instead of `url`: a program Pi starts inside its container, such as the `browser` server |
| `exposure` | `direct`: Pi sees each tool individually. `deferred`: Pi loads them when it needs them (see Pi's `docs/mcp.md` for other options) |
| `toolExposure` | Per-tool overrides of `exposure`, e.g. `"hidden"` for a tool your model can't use |
| `description` | What the server is for, shown to Pi |

**An MCP server outside the sandbox network,** especially one that needs a token, goes through the gateway:
1. Uncomment the `host-mcp` route in `Caddyfile`.
2. Put the token in pibox's `.env`: `MCP_TOKEN=...`
3. Point `url` at `http://gateway:8700/host-mcp/<path>`.

The gateway adds the token and a Host header the server accepts, so the token never reaches Pi.

- **Pi expands `${VAR}`** only in `env` and `headers`, not in `url`.
- **`/mcp` toggles inside Pi won't save,** because the file is read-only. Edit it here.
- **An MCP server that stores things** (notes, memory) carries what Pi saves in one project into every other project, with no review. Read-only tools, like docs lookup, don't.

## instructions.md

Added to Pi's system prompt in every project. Use it to tell Pi when and how to use your MCP tools. A trusted project's own `.pi/APPEND_SYSTEM.md` replaces it.
