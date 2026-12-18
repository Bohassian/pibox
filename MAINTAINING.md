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
| Pi | `pi/package.json`, `pi/package-lock.json` | `@earendil-works/pi-coding-agent@1.5.0` | 2026-11-02 (an approved exception, below) |
| Node (Pi's base image) | `pi/Dockerfile` | `node:24.22.2-trixie-slim`, by digest | 2026-10-27; digest 2026-11-05 |
| Caddy (the gateway) | `gateway/Dockerfile` | `caddy:2.11.7-alpine`, by digest | 2026-10-03; digest 2026-10-30 |
| Playwright MCP (the browser server) | `pi/package.json`, `pi/package-lock.json` | `@playwright/mcp@0.0.86`, with `playwright` and `playwright-core` `1.66.0-alpha-2026-11-18` (pinned exactly by it) | 2026-11-18 |
| mise (the toolchain installer) | `tools/Dockerfile`, by checksum per architecture | `v2026.12.2` | 2026-12-03 |
| Debian packages (`git`, `ripgrep`, `fd-find`, `chromium`, `python3`) | not pinned | what Debian 13 ships at build time | |

- **Pi 1.5.0 is an approved exception** to the 14-day rule. 1.4.0 pins `undici` and `minimatch` versions with open advisories (1 high, 2 moderate), and 1.5.0 audits clean. The lock was resolved with `--before=2026-11-03`. Besides Pi's own `@earendil-works/*` packages, these came in under 14 days old, required by 1.5.0's pins:
  - `@aws-sdk/*` and `@smithy/*` (the Bedrock provider, 2026-10-28 to 10-30);
  - `minimatch@11.0.3` and `@isaacs/nonrecursive-glob-match@1.0.3` (10-28);
  - `@types/node@26.6.6` (10-28), `bowser@2.15.0` (10-26), `tslib@2.9.1` (10-30), `ws@8.22.1` (10-31).

  Two packages have install scripts (`@google/genai`, `protobufjs`). They don't run.
- **Playwright and Chromium versions.** `playwright-core` 1.66 is built for Chromium 159; the image uses Debian's Chromium, which follows Chrome stable. Playwright usually works across nearby versions, but only its own build is guaranteed. If the browser server fails to drive Chromium after a Debian update or a Playwright bump, compare the two versions first (`chromium --version` in the image, `browsers.json` in `playwright-core`). Tested together: Debian's Chromium 156.0.8078.149 with Playwright 1.66.0-alpha-2026-11-18 (2026-12-18). Playwright and its MCP server have no install scripts.
- **mise** is pinned by SHA-256 for each architecture. To bump: pick a release at least 14 days old, download its `SHASUMS256.asc`, check it with GPG against mise's release key (fingerprint `24853EC9F655CE80B48E6C3A8B81C9D17413A06D`, from [mise's install docs](https://mise.jdx.dev/installing-mise.html)), and copy the `linux-x64` and `linux-arm64` lines into `tools/Dockerfile`. Then bump the `pibox-tools` image tag. The toolchains it installs are not pinned by pibox: projects choose them, and mise skips any less than 14 days old.
- **The tools image shares the Pi image's base digest.** Bump them together: mise's installs can depend on the system they were installed on, and Pi runs them.
- **Node's digest** is a rebuild of 24.22.2 with Debian updates, published 10 days before it was pinned.
- **Debian packages aren't pinned.** Debian stable only takes security and bug fixes, so a rebuild picks those up.

**Waiting for the 14-day cutoff:**
- **Caddy 2.11.9** (2026-11-05): PHP, FastCGI and file-server fixes the gateway doesn't use. Bump on or after **2026-11-19**.
- **Node 24.22.3** (2026-11-10): a security release for HTTP/2 and TLS. Pi only speaks plain HTTP/1.1 to the sandbox network, so it waits. Bump on or after **2026-11-24**.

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
  node:24.22.2-trixie-slim npm install --package-lock-only --ignore-scripts --before=YYYY-MM-DD
docker run --rm -u "$(id -u):$(id -g)" -e HOME=/tmp -v "$PWD/pi:/w" -w /w \
  node:24.22.2-trixie-slim npm audit
git diff pi/package-lock.json    # review what moved
```

- **The cutoff** makes npm pick only versions published before it, unless Pi's own pins require something newer. List those under the exception.
- **The subagent extension** (`pi/extensions/subagent/index.ts`) imports Pi's `examples/extensions/subagent/index.ts` by its path in the image. After a bump, check that the file is still there and still exports the tool as its default, read the changelog for changes to it (for example its tool parameters: the wrapper blocks any `agentScope` other than `"user"`), and run a subagent in a real session.
- **A new package with an install script:** check it with `npm view <pkg> scripts`. Scripts never run here, so a package that needs one installs cleanly, then fails.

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
