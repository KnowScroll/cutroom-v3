# cutroom-v3

Turns a request into a vertical reel: a cheap model plans it and writes each scene as HTML with a
GSAP timeline; code joins, checks and renders it. Early build: `node src/cli.ts make "<brief>"` plans a
reel, writes its scenes, joins them into one page, checks it, has a model look at it, has what is
wrong fixed one scene at a time and renders the video. Before it renders, the model looks once more at
the scenes that were changed, and one that a fix made worse goes back once.
`node src/cli.ts script "<brief>"` finds the story and makes only its script, checks it and draws it
into `script.html`; `script --plan <plan.json>` does that with a script that is there and calls no
model. `make` builds either kind: a story with figures, or a diagram.
`node src/cli.ts render <run folder>` renders a run again without calling a model. `ffmpeg` and
`ffprobe` must be on the PATH.

`CUTROOM_LLM_MODEL` names the model (unset: `MiniMax-M3`), and the name picks the service and the key
read from the file that `CUTROOM_ENV_FILE` names: `MINIMAX_API_KEY`; `OPENROUTER_API_KEY` for a name with
`/`; `ANTHROPIC_API_KEY` for `claude-`; `COMMANDCODE_API_KEY` for `commandcode:`, as in
`commandcode:deepseek/deepseek-v4.1-flash`.

The model thinks before it answers only where it checks a story (`logic`, `facts`), where it says how
each thing is to be drawn (`describe`) and where it picks the better of two drawings or scenes
(`pick`). `CUTROOM_THINKING` turns that on for the steps it names, read from left to right: `plan,scene`, `plan=high,scene=low`, `all`, `all,look=off`. The steps are `idea`,
`logic`, `facts`, `cast`, `acts`, `words` (a story with figures), `plan`, `picture` (the second call of a script;
unless it is named it thinks as `plan` does), `describe`, `draw` (also a drawing sent back), `pick`, `choose`,
`scene`, `fix` (a scene sent back) and `look`; the levels are `off`, `low`,
`medium`, `high` and `on`, which is `medium`. MiniMax-M3 has no levels, only on and off.
`log.json` keeps the level asked for in each call. A call whose thinking reaches the token limit is
made once more without thinking, with a note in `log.json`.

The other choices are in one JSON file, named by `--settings <file>` or `CUTROOM_SETTINGS`:
[settings/default.json](settings/default.json) shows every option with its default, and design §9 says
what each does. A `CUTROOM_` variable wins over the file.

`script "<brief>" --draw` stops after the drawings, so that they can be judged before any reel is made:
`script.html` shows them in every scene. `make --plan <plan.json> --drawings <drawings.json>` goes on
with both.

`CUTROOM_WRITER=reel` has one call write all scenes, instead of a call for each (`scenes`, the default); only a scene with something wrong is written again. It thinks when `scene`
does, and `log.json` says which of the two made a reel. `--plan <plan.json>` makes a reel from the plan of
another run, so that both can be compared on the same one.

Design: [docs/design.md](docs/design.md). Plan: [docs/plan.md](docs/plan.md). Agent rules:
[AGENTS.md](AGENTS.md). Third-party material: [THIRD_PARTY.md](THIRD_PARTY.md).

Checks (Node 22.18 or later): `npm ci`, which also turns on the commit hook, then `npm run check`
(guard, format, lint, types, tests).
