# cutroom-v3

Turns a request into a vertical reel: a cheap model plans it and writes each scene as HTML with a
GSAP timeline; code joins, checks and renders it. Early build: there are no commands yet.

Design: [docs/design.md](docs/design.md). Plan: [docs/plan.md](docs/plan.md). Agent rules:
[AGENTS.md](AGENTS.md). Third-party material: [THIRD_PARTY.md](THIRD_PARTY.md).

Checks (Node 22.18 or later): `npm ci`, then `npm run check` (format, lint, types, tests).
