# pibox

A dockerized setup for running pi.dev to interface with local, locally networked, and cloud-based LLMs.

## Invariants
- pi.dev is given strict access restrictions and the access that it is given is clearly and transparently explained to the user

## Dependencies (supply chain)
- Only releases ≥14 days old; exact pins; lockfile via `npm ci`. Note the release
  date in pin comments for Docker images (no automatic gate there).
- Install scripts are off (.npmrc). Check `npm view <pkg> scripts` before adding a
  native package.

## Priorities for every change
- Security: say how the change affects the invariants above.
- Clarity: document setup and usage instructions clearly and thoroughly.