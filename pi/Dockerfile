# Sandboxed Pi coding agent. Runs on the pibox sandbox network, which is
# internal (no route off the host): it reaches only the model and MCP servers
# attached to that network. Only the project folder in PI_WORKSPACE is mounted.
# Base image tag is not yet pinned to an exact release/digest (see README,
# "Dependencies").
FROM node:24-bookworm-slim

# git for diffs/history, ripgrep + fd so Pi never tries to download them.
RUN apt-get update && apt-get install -y --no-install-recommends \
    bash ca-certificates git ripgrep fd-find \
  && ln -s /usr/bin/fdfind /usr/local/bin/fd \
  && rm -rf /var/lib/apt/lists/*

# Pi's version is pinned in package.json and its whole dependency tree, with
# integrity hashes, in package-lock.json. Pi 1.5.0 (released 2026-11-02) is an
# approved exception to the 14-day rule (it clears the 1.4.0 audit findings in
# undici/minimatch); the lock was resolved with --before=2026-11-03, and the
# packages it pulled in under 14 days old are listed in README, "Dependencies".
# Bump deliberately after re-reviewing, and regenerate the lockfile (README).
# .npmrc turns install scripts off; --ignore-scripts says so again here. None
# of the dependency install scripts are needed at runtime.
WORKDIR /opt/pi
COPY package.json package-lock.json .npmrc ./
RUN npm ci --ignore-scripts --omit=dev
ENV PATH=/opt/pi/node_modules/.bin:$PATH

WORKDIR /workspace
ENTRYPOINT ["pi"]
