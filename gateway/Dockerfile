# The gateway: the only way out of the sandbox network. Caddy, forwarding only
# the routes in the backend's Caddyfile (README, "The gateway").
#
# caddy 2.11.7 (released 2026-10-03); this alpine image digest was published
# 2026-10-30. Both are past the 14-day rule (AGENTS.md). 2.11.8 and 2.11.9
# (2026-11-04/05) fix PHP, FastCGI and file-server issues the gateway doesn't
# use; bump to them once they're 14 days old.
FROM caddy:2.11.7-alpine@sha256:e70b164da81ef698b3ad19af799ea6086ce6d9e48ed4079eb9fe26f6fbf14ee5

# The image grants the binary cap_net_bind_service (for ports below 1024).
# The gateway listens on 8080 and runs with every capability dropped, and a
# binary that demands a capability it can't get refuses to start, so remove it.
RUN setcap -r /usr/bin/caddy
