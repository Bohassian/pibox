# Maintaining pibox

For whoever updates pibox itself. Using pibox is covered in [README.md](README.md).

## Dependencies

Supply-chain rules are in `AGENTS.md`:
- releases at least 14 days old;
- exact pins;
- `npm ci` from the lockfile;
- install scripts off (`pi/.npmrc`, plus `--ignore-scripts` in the Dockerfile).

| Component | Pinned in | Version | Released |
|---|---|---|---|
| Pi | `pi/package.json`, `pi/package-lock.json` | `@earendil-works/pi-coding-agent@1.8.0` | 2026-12-03 |
| Node (Pi's and the tools installer's base image) | `pi/Dockerfile`, `tools/Dockerfile` | `node:24.23.0-trixie-slim`, by digest | 2026-11-30; digest 2026-12-01 |
| Caddy (the gateway) | `gateway/Dockerfile` | `caddy:2.11.9-alpine`, by digest | 2026-11-05; digest 2026-11-13 |
| Playwright MCP (the browser server) | `pi/package.json`, `pi/package-lock.json` | `@playwright/mcp@0.0.86`, with `playwright` and `playwright-core` `1.66.0-alpha-2026-11-18` (pinned exactly by it) | 2026-11-18 |
| SearXNG (web search) | `docker-compose.yml`, by digest | `searxng/searxng:2026.12.16-8394d4f5b` | 2026-12-16 |
| mise (the toolchain installer) | `tools/Dockerfile`, by checksum per architecture | `v2026.12.2` | 2026-12-03 |
| Debian packages (`git`, `ripgrep`, `fd-find`, `chromium`, `python3`) | not pinned | what Debian 13 ships at build time | |

- **Pi 1.8.0's lock** was resolved with `--before=2026-12-04`, so every package in it is past the 14-day rule. One package has an install script (`protobufjs`); it doesn't run.
- **Open advisories in Pi's tree** (`npm audit` in `pi/`), all moderate or low, none affecting how pibox runs Pi:
  - `semver` (ReDoS when parsing a hostile version range; Pi parses only its own);
  - `@stablelib/ed25519` via `standardwebhooks` (signature malleability when verifying incoming webhooks; Pi receives none);
  - `minimatch` (low).

  Pi 1.10.0 (2026-12-11) fixes them, so they wait for it.
- **Playwright and Chromium versions.** `playwright-core` 1.66 is built for Chromium 159; the image uses Debian's Chromium, which follows Chrome stable. Playwright usually works across nearby versions, but only its own build is guaranteed. If the browser server fails to drive Chromium after a Debian update or a Playwright bump, compare the two versions first (`chromium --version` in the image, `browsers.json` in `playwright-core`). Tested together: Debian's Chromium 156.0.8078.149 with Playwright 1.66.0-alpha-2026-11-18 (2026-12-18). Playwright and its MCP server have no install scripts.
- **mise** is pinned by SHA-256 for each architecture. To bump: pick a release at least 14 days old, download its `SHASUMS256.asc`, check it with GPG against mise's release key (fingerprint `24853EC9F655CE80B48E6C3A8B81C9D17413A06D`, from [mise's install docs](https://mise.jdx.dev/installing-mise.html)), and copy the `linux-x64` and `linux-arm64` lines into `tools/Dockerfile`. Then bump the `pibox-tools` image tag. The toolchains it installs are not pinned by pibox: projects choose them, and mise skips any less than 14 days old.
- **The tools image shares the Pi image's base digest.** Bump them together: mise's installs can depend on the system they were installed on, and Pi runs them.
- **SearXNG has no versioned releases.** Each image is tagged `<build date>-<commit>`, and the date is the release date for the 14-day rule. Its settings (`searxng/settings.yml`) name engines and options; after a bump, check that SearXNG still starts with them (`docker compose --profile search up searxng` shows errors) and that the web search checks in the README pass. Engines break as search sites change, which is the usual reason to bump.
- **The web extension** (`pi/extensions/web/index.ts`) uses only Pi's extension API and Node's `fetch`. After a Pi bump, check that `web_search` and `web_fetch` still appear in a session with web search on.
- **Debian packages aren't pinned.** Debian stable only takes security and bug fixes, so a rebuild picks those up.

**Waiting for the 14-day cutoff:**
- **Pi 1.10.0** (2026-12-11): clears the advisories above. Bump on or after **2026-12-25**, after reading the 1.9 and 1.10 changelogs for changes to the subagent example and the extension API.
- **Node 24.24.0** (2026-12-07): a security release for TLS, HTTP/2, crypto and proxy handling. Pi only speaks plain HTTP/1.1 to the sandbox network, so it waits. Bump on or after **2026-12-21**, in `pi/Dockerfile` and `tools/Dockerfile` together (and local_mcp's).

## Updating dependencies

Versions only move deliberately. For each bump:

1. **Find the newest release at least 14 days old,** and note its date:
   - Pi: `npm view @earendil-works/pi-coding-agent time --json`
   - Node: [nodejs.org/dist/index.json](https://nodejs.org/dist/index.json) (`security` flags security releases)
   - Caddy: [its GitHub releases](https://github.com/caddyserver/caddy/releases)
2. **A security release under 14 days old?** Read its notes. If the fix affects how pibox uses the component, bump now and record the exception above. If not, add it to the waiting list.
3. **Make the change** (below), then **bump the image tag** in `docker-compose.yml`: `pibox-pi:<pi version>-<n>`, `pibox-gateway:<caddy version>-<n>`. Raise `<n>` for a change that keeps the version.
4. **Rebuild and check:** `docker compose build`, the commands in the README's [Verify the sandbox](README.md#verify-the-sandbox), and a short real session.
5. **Record the dates** in the Dockerfile's pin comment and in the table above.

### Pi

Change the version in `pi/package.json`, then regenerate the lockfile with a cutoff 14 days back. Run it in the same Node image the Dockerfile uses:

```bash
docker run --rm -u "$(id -u):$(id -g)" -e HOME=/tmp -v "$PWD/pi:/w" -w /w \
  node:24.23.0-trixie-slim npm install --package-lock-only --ignore-scripts --before=YYYY-MM-DD
docker run --rm -u "$(id -u):$(id -g)" -e HOME=/tmp -v "$PWD/pi:/w" -w /w \
  node:24.23.0-trixie-slim npm audit
git diff pi/package-lock.json    # review what moved
```

- **The cutoff** makes npm pick only versions published before it, unless Pi's own pins require something newer. List those under the exception.
- **The subagent extension** (`pi/extensions/subagent/index.ts`) imports Pi's `examples/extensions/subagent/index.ts` by its path in the image. After a bump, check that the file is still there and still exports the tool as its default, read the changelog for changes to it (for example its tool parameters: the wrapper blocks any `agentScope` other than `"user"`), and run a subagent in a real session.
- **A new package with an install script:** check it with `npm view <pkg> scripts`. Scripts never run here, so a package that needs one installs cleanly, then fails.

### SearXNG

Pick the newest tag at least 14 days old from [Docker Hub](https://hub.docker.com/r/searxng/searxng/tags), and pin it with its digest (the multi-arch index) in `docker-compose.yml`, the same way as below:

```bash
docker buildx imagetools inspect searxng/searxng:YYYY.M.D-<commit> | grep -m1 Digest
```

Update the date in the service's comment and in the table above. The image is pulled, not built, so there's no pibox tag to bump.

### Node or Caddy (base images)

Pin the exact version tag and its digest. The digest is the multi-arch index, so one pin works on Intel and Apple silicon:

```bash
docker buildx imagetools inspect node:24.X.Y-trixie-slim | grep -m1 Digest
docker buildx imagetools inspect caddy:2.X.Y-alpine | grep -m1 Digest
```

- Put `<tag>@<digest>` on the `FROM` line.
- **Note both dates:** the release, and when the digest was published (under the tag on Docker Hub: [node](https://hub.docker.com/_/node/tags), [caddy](https://hub.docker.com/_/caddy/tags)). Official images get rebuilt with OS updates, so a digest can be newer than its release.
- **For Node,** also update the image in the lockfile commands above, and `.tool-versions`.

## Not yet done: running under concord

[concord](../concord) launches Pi with a pinned model behind a local enforcement proxy. pibox could be its Linux sandbox, but that isn't wired up. Missing:

- **A way to reach concord's proxy,** which listens on the host's loopback, which the sandbox can't reach by design. Likely a Unix socket mounted into the container.
- **Extra mounts** for concord's generated extension and per-session config dir, including the targets of its symlinks.
- **A non-interactive mode** with a clean stdout, for `pi --mode rpc` and `--mode json`.
