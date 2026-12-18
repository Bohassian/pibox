# Sandboxed Pi coding agent. Runs on the pibox sandbox network, which is
# internal (no route off the host): it reaches only the model and MCP servers
# attached to that network. Only the project folder in PI_WORKSPACE is mounted.
#
# Node 24.22.2 (released 2026-10-27) on Debian 13, pinned by digest (the
# multi-arch index, so amd64 and arm64 both resolve). This digest was
# published 2026-11-05, a rebuild of the same Node release with Debian
# updates; local_mcp pins the same one. 24.22.3 (2026-11-10) is a security
# release fixing HTTP/2 and TLS issues; Pi here speaks plain HTTP/1.1 to
# containers on the sandbox network only, so it waits until 2026-11-24 like
# any other release. How to bump: MAINTAINING.md, "Updating dependencies".
FROM node:24.22.2-trixie-slim@sha256:0820eaa85e07d0490446dd01d14707e17e6108a36988cf374899cd057eb3812d

# git for diffs/history, ripgrep + fd so Pi never tries to download them.
# chromium for the browser MCP server (backend.example/mcp.json, "browser"):
# Debian's build, signed by Debian, rather than Playwright's own download,
# which install scripts would fetch and pibox turns those off.
# python3 because models reach for it for one-off scripts; without it they
# burn turns working around its absence. Standard library only: no pip or
# venv, since installs can't download anything in the sandbox.
RUN apt-get update && apt-get install -y --no-install-recommends \
    bash ca-certificates git ripgrep fd-find chromium python3 \
  && ln -s /usr/bin/fdfind /usr/local/bin/fd \
  && rm -rf /var/lib/apt/lists/*

# Pi's version is pinned in package.json and its whole dependency tree, with
# integrity hashes, in package-lock.json. Pi 1.5.0 (released 2026-11-02) is an
# approved exception to the 14-day rule (it clears the 1.4.0 audit findings in
# undici/minimatch); the lock was resolved with --before=2026-11-03, and the
# packages it pulled in under 14 days old are listed in MAINTAINING.md,
# "Dependencies". Bump deliberately after re-reviewing, and regenerate the
# lockfile (MAINTAINING.md).
# .npmrc turns install scripts off; --ignore-scripts says so again here. None
# of the dependency install scripts are needed at runtime.
WORKDIR /opt/pi
COPY package.json package-lock.json .npmrc ./
RUN npm ci --ignore-scripts --omit=dev
ENV PATH=/opt/pi/node_modules/.bin:$PATH

# pibox's own extensions, owned by root so Pi (running as your user) can't
# change them. pi/agent.example/settings.json loads the subagent one (README,
# "Subagents"); it wraps the example that ships in the Pi package above.
COPY extensions /opt/pibox/extensions

# Puts the project's toolchains on PATH for bash commands only (BASH_ENV in
# docker-compose.yml; README, "Project toolchains"). Root-owned, like the
# extensions, so Pi can't change it.
COPY project-tools.sh /opt/pibox/project-tools.sh

WORKDIR /workspace
ENTRYPOINT ["pi"]
