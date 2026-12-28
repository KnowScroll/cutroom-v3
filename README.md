# cutroom-v3

Turns a request into a vertical reel: a cheap model plans it and writes each scene as HTML with a
GSAP timeline; code joins, checks and renders it. Early build: `node src/cli.ts make "<brief>"` plans a
reel, writes its scenes, joins them into one page, checks it, has a model look at it, has what is
wrong fixed one scene at a time and renders the video. `node src/cli.ts render <run folder>` renders a
run again without calling a model. `ffmpeg` and `ffprobe` must be on the PATH.

Design: [docs/design.md](docs/design.md). Plan: [docs/plan.md](docs/plan.md). Agent rules:
[AGENTS.md](AGENTS.md). Third-party material: [THIRD_PARTY.md](THIRD_PARTY.md).

Checks (Node 22.18 or later): `npm ci`, then `npm run check` (format, lint, types, tests).
