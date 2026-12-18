# The gateway: the only way out of the sandbox network. Caddy, forwarding only
# the routes in the backend's Caddyfile (README, "The gateway").
#
# caddy 2.11.9 (released 2026-11-05); this alpine image digest was published
# 2026-11-13. Both are past the 14-day rule (AGENTS.md).
FROM caddy:2.11.9-alpine@sha256:003a97808e781aa9f7e75cc2f43d34d461099031faf5e20faefb9f61126836f0

# The image grants the binary cap_net_bind_service (for ports below 1024).
# The gateway listens on 8700 and runs with every capability dropped, and a
# binary that demands a capability it can't get refuses to start, so remove it.
RUN setcap -r /usr/bin/caddy
