#!/bin/sh
# Installs the tools declared in the version files at /in (copied by bin/pibox
# from the project folder), then prints their bin directories on one
# line, separated by colons, for Pi's PATH. Everything else goes to stderr,
# so stdout carries only that line.
set -eu
mkdir -p /tmp/mise/cache /tmp/mise/state /tmp/mise/config /tmp/home /tmp/xdg-cache
cd /in
mise install >&2
mise bin-paths | paste -sd: -
