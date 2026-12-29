# cutroom-v3

Turns a request into a vertical reel: a cheap model plans it and writes each scene as HTML with a
GSAP timeline; code joins, checks and renders it. Early build: `node src/cli.ts make "<brief>"` plans a
reel, writes its scenes, joins them into one page, checks it, has a model look at it, has what is
wrong fixed one scene at a time and renders the video. Before it renders, the model looks once more at
the scenes that were changed, and one that a fix made worse goes back once.
`node src/cli.ts render <run folder>` renders a run again without calling a model. `ffmpeg` and
`ffprobe` must be on the PATH.

The model does not think before it answers. `CUTROOM_THINKING` turns that on for the steps it names,
read from left to right: `stage,scene`, `stage=high,scene=low`, `all`, `all,look=off`. The steps are
`plan`, `choose`, `stage`, `scene`, `fix` (a stage or a scene sent back) and `look`; the levels are
`off`, `low`, `medium`, `high` and `on`, which is `medium`. MiniMax-M3 has no levels, only on and off.
`log.json` keeps the level asked for in each call. A call whose thinking reaches the token limit is
made once more without thinking, with a note in `log.json`.

Design: [docs/design.md](docs/design.md). Plan: [docs/plan.md](docs/plan.md). Agent rules:
[AGENTS.md](AGENTS.md). Third-party material: [THIRD_PARTY.md](THIRD_PARTY.md).

Checks (Node 22.18 or later): `npm ci`, then `npm run check` (format, lint, types, tests).
