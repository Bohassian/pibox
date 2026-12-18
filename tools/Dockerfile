# The toolchain installer: installs the language versions a project declares
# (Ruby, Python, Node, Go, ...) into the pibox-tools volume, which Pi's
# container mounts read-only (README, "Project toolchains"). Uses mise.
#
# It has internet access, which Pi never does, so what it can be told to do
# is kept narrow:
#   - It never sees the project. bin/pibox gives it only the version files
#     (regular files, no symlinks), so nothing else can leave through it.
#   - mise runs in safe mode, for config you didn't write: a mise.toml's
#     [env], [tasks], hooks and [settings] are ignored. Only [tools] counts.
#   - Only mise's core tools (Ruby, Python, Node, Go, Rust, Java, ...) and
#     the curated aqua registry: prebuilt, verified downloads. Every other
#     backend is disabled: those that run plugin scripts, build packages, or
#     fetch arbitrary URLs, and github, which downloads any repo's releases.
#   - No compiling. Node and Python are set to prebuilt-only. Ruby is left
#     unset on purpose: ruby.compile=false makes mise fetch and run
#     ruby-build (an unpinned script) just to list versions
#     (https://mise.jdx.dev/lang/ruby.html). Unset, it lists versions from
#     mise's versions host and installs jdx/ruby's prebuilt builds. A version
#     with no prebuilt build would fall back to compiling, which fails here:
#     there are no compilers, and /tmp is a noexec tmpfs, so a downloaded
#     build script can't run.
#   - Versions published less than 14 days ago are skipped (AGENTS.md).
#
# The same Node/Debian base as pi/Dockerfile, pinned by the same digest: mise's
# installs can depend on the system they were installed on, and Pi runs them.
FROM node:24.23.0-trixie-slim@sha256:83079001d4ca6bf276035aa1c7b819b9542fc87a858a4fdc52ccc014bbf92143 AS base
# xz-utils for .tar.xz downloads (Node's builds, among others).
RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates xz-utils \
  && rm -rf /var/lib/apt/lists/*

# mise v2026.12.2 (released 2026-12-03), one stage per CPU architecture.
# Checksums from the release's SHASUMS256.txt, whose GPG signature was checked
# against mise's published release key, fingerprint
# 24853EC9F655CE80B48E6C3A8B81C9D17413A06D (https://mise.jdx.dev/installing-mise.html).
# ADD --checksum fails the build if the download doesn't match.
FROM base AS mise-amd64
ADD --checksum=sha256:dac16fb5eb713f043378f016d1c0b62119e19023e6a469e56504f0f10cb1bab5 --chmod=755 \
  https://github.com/jdx/mise/releases/download/v2026.12.2/mise-v2026.12.2-linux-x64 /usr/local/bin/mise
FROM base AS mise-arm64
ADD --checksum=sha256:66c361edebb8c9d348db2772b6d585fbe1d8aaf28bf35786773a5fbe012420f7 --chmod=755 \
  https://github.com/jdx/mise/releases/download/v2026.12.2/mise-v2026.12.2-linux-arm64 /usr/local/bin/mise

FROM mise-${TARGETARCH}
# Installs go to the volume, at the same path Pi mounts it: some builds record
# their own location. Everything else mise writes goes to /tmp (a tmpfs).
# HOME and XDG_CACHE_HOME too: verifying GitHub attestations fetches
# Sigstore's trust root and caches it in the user cache dir, not
# MISE_CACHE_DIR, and the rest of the filesystem is read-only. Never turn
# attestation checks off instead: they prove a build is the one its project
# published.
ENV HOME=/tmp/home \
    XDG_CACHE_HOME=/tmp/xdg-cache \
    MISE_DATA_DIR=/opt/mise \
    MISE_CACHE_DIR=/tmp/mise/cache \
    MISE_STATE_DIR=/tmp/mise/state \
    MISE_CONFIG_DIR=/tmp/mise/config \
    MISE_SAFE=1 \
    MISE_YES=1 \
    MISE_MINIMUM_RELEASE_AGE=14d \
    MISE_NODE_COMPILE=false \
    MISE_PYTHON_COMPILE=false \
    MISE_DISABLE_BACKENDS=asdf,vfox,cargo,conda,dotnet,forgejo,gem,github,gitlab,go,http,npm,packslip,pypi,s3,spinel,spm \
    MISE_IDIOMATIC_VERSION_FILE_ENABLE_TOOLS=node,python,ruby
COPY install.sh /usr/local/bin/pibox-install-tools
ENTRYPOINT ["/usr/local/bin/pibox-install-tools"]
