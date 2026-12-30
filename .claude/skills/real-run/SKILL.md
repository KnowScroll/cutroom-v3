---
name: real-run
description: Make a real reel with cutroom-v3 (`node src/cli.ts make`), which calls a paid model, or render a saved run again. Use before any real run, when the owner asks for a reel, and to log or explain a run.
---

# Make a real run

A run is one `make` that calls a model, whether it finishes or not. `render` calls none and is free.

## Before

1. The issue or the owner names this run. The budget is in `HANDOFF.md` §2 and the count in `PROGRESS.md` "Real runs"; past the budget is the owner's.
2. No other run and no other render on this computer. A render takes about 1.8 GB, and run 17 was stopped for lack of memory.
3. The key is there. Look at the name only, never the value:
   `node -e "const {parseEnv}=require('node:util');console.log('MINIMAX_API_KEY' in parseEnv(require('node:fs').readFileSync(process.env.CUTROOM_ENV_FILE,'utf8')))"`
4. The settings (`CUTROOM_THINKING`, `CUTROOM_WRITER`, `--plan`) are those that `PROGRESS.md` "Now" gives for this run, in the owner's words. Do not choose others.

## Run

- `CUTROOM_ENV_FILE=C:\Users\XZNON\cutroom-v2\.env` and `CUTROOM_VAR=C:\Users\XZNON\cutroom-v3\var`. Without the second, a run made in a worktree lands in that worktree and goes with it.
- `node src/cli.ts make "<brief>" --seconds <n> --name <slug>`, in the background: with thinking on it takes 20 to 35 minutes.
- Write the row in `PROGRESS.md` when it starts, so that a run that dies is counted too.

## After

1. Look at stills of every scene and at `log.json`: errors left, plain cards, notes, dropped connections. "0 errors" is not a verdict.
2. Fill in the row: seconds, tokens in and out, what is wrong and in which scene, the folder.
3. A fault gets a cause (step and file) before any rerun. No second try to get a better one.
4. Give the owner the path of `out.mp4`. The owner says whether it is good.
