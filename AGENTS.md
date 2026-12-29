# AGENTS.md

Rules for every agent working in this repo. Motto: **Lightweight. Fast. Simple.**

cutroom-v3 turns a request into a vertical reel: a cheap model plans it and writes each scene as HTML with a GSAP timeline, code joins, checks and renders it. Architecture and decisions: `docs/design.md` (source of truth). Order and dependencies: `docs/plan.md`. Task status: GitHub issues. Background research: `docs/research/` (a record, not rules).

## Start with the task

- Read your issue (`gh issue view <n>`), the design sections it cites, and the files it names. Do not load whole documents or the whole tree when a section will do.
- Decisions (design §1) are not yours to change. Implementation details are. If the issue conflicts with the design, or the design cannot work, stop and report it to the orchestrator with evidence; do not route around it.
- Stay in scope: the issue's "What changes". Note anything else you find in your report; do not fix it.

## Engineering standards

- Our code is strict TypeScript in `src/` and `test/`. Node >= 22.18 runs `.ts` directly (type stripping): erasable syntax only (no `enum`, `namespace`, parameter properties); import with the `.ts` extension. `tsc --noEmit` is the type check; there is no build step.
- No `any`, `as unknown as`, `@ts-ignore`, `@ts-expect-error`, non-null `!` or `eslint-disable` without a one-line comment saying why it is safe.
- Validate every outside input at the edge (model answers, checker output, files read back) with zod; trust typed values inside.
- What runs inside the page is not our source: model-written scenes are run output under `var/`, and copied HyperFrames pieces keep their own style, their licence notice and a note of what we changed (`THIRD_PARTY.md`). No lint or type rules apply to either.
- Dependencies: runtime `zod` and `puppeteer-core` (D23). Dev: `typescript`, `@types/node`, `eslint`, `typescript-eslint`, `prettier`, and `hyperframes` (pinned) until the checker is ours too (design §5). Prefer Node built-ins (`node:child_process`, `node:test`, `fetch`, `node:util` `parseEnv`). A new dependency needs a reason in the PR body.
- No abstractions for futures nobody asked for: no plugin systems, no generic job frameworks, no wrappers around one call.
- Comments only where the code cannot say it (a measured threshold, a reason a check exists).
- No topic code: nothing in `src/`, `guide/`, `looks/` or `blocks/` names a subject (sky, circle, headphones). A fix is made once, in the shared layer.

## Checks

```
npm run format:check    prettier
npm run lint            eslint, typescript-eslint strictTypeChecked
npm run typecheck       tsc --noEmit
npm test                node --test
npm run check           all four; must pass before a PR
```

Tests check behaviour (what the tool does with real files and processes), not internals. Fakes only at the process and network edge (`test/fixtures/`: a fake model server, a fake renderer). Tests never call a real model, download a browser or need a key. Never weaken a test, a check or a threshold to get green. Never say a check passed unless you ran it and saw it pass.

### Few and fast (the owner's rule: speed is the priority)

- Write only the tests the issue's `Tests` section names. One test per behaviour; no second test of the same thing from another angle.
- No test of what the type check or lint already proves, of a constant, of a prompt's wording, or of a library's own behaviour.
- The whole `npm test` stays under 30 seconds and no single test over 2 seconds: no sleeps, no real timers, no network, no browser, no real model.
- A real run is made only where the issue names one. No extra run "to be sure", no repeat of a run that passed.
- A test that slows the suite or repeats another is removed in the PR that notices it.

## Failure handling

- The same approach failing twice: stop. Find the root cause (docs, an isolated test, the evidence) and decide whether it is our code or the technology.
- An unsuitable technology is replaced with a verified alternative, its other uses in the repo are checked, and the decision is recorded in the issue (a dated line in design §1 only if the owner changes a decision).
- No speculative fixes, silent fallbacks, retries that hide errors or temporary patches.
- No re-rolling to a pass: a failure seen in a real run gets a cause (step and file) before any rerun.

## Secrets and safety

- The keys live in the owner's existing `.env`, named by `CUTROOM_ENV_FILE`. Never print, log, copy or commit it or any key; read it with `node:util` `parseEnv`; never pass a key to a child process. The repo is **public**.
- Never commit `var/`, `.mp4` files, run outputs, `node_modules` or any GSAP file.
- **Read-only folders:** `C:\Users\XZNON\cutroom-v2`, `C:\Users\XZNON\cutroom-v2-dev`, `C:\Users\XZNON\cutroom-v2-worktrees`, `C:\Users\XZNON\hyperframes-minimax`. Take a cutroom-v2 file with `git -C C:\Users\XZNON\cutroom-v2-dev show origin/dev:<path>`; never write, stage, stash, check out or run anything there.
- **Never open, list or touch anything under `C:\Users\XZNON\Cutroom`.**
- Kill only a PID you started; kill its whole tree (`taskkill /PID <pid> /T /F` on Windows), since the renderer starts Chrome. Never `pkill`, `killall` or kill by pattern.
- Real runs cost quota: one at a time on the machine, output under `var/runs/`, counted against the budget in `HANDOFF.md`, and every run logged in `PROGRESS.md`.
- Never `npx` a bare package name (a public npm package called `cutroom` exists); use `npm exec --no-install` or `node src/cli.ts`.
- HyperFrames CLI: only `init`, `catalog`, `add`, `lint`, `check`, `validate`, `inspect`, `snapshot`, `render`, `docs`, with `HYPERFRAMES_NO_TELEMETRY=1`, `DO_NOT_TRACK=1`, `HYPERFRAMES_SKIP_SKILLS=1`. Never `auth`, `publish`, `cloud`, `lambda`, `cloudrun`, `feedback`, `telemetry`, `skills`.
- No personal detail (a name, an email, a contact) in any request to an outside service. The one exception: the value of `WIKIMEDIA_CONTACT` in the request header to Wikimedia, read from the key file and never written to a file, a log, an issue or a commit.

## Git and GitHub

- One issue, one branch `claude/<issue>-<short-slug>` from the latest `origin/main`, one PR to `main`. Squash merge on green; the branch is deleted. Nothing deploys from this repo yet.
- The only direct pushes to `main`: the first commit that sets the project up, and the orchestrator committing `PROGRESS.md`.
- Commit subject: a plain-English outcome ("Write each scene in its own model call"). Commits end with the attribution lines the session gives you.
- PR body:
  ```
  Closes #<n>.
  ## What changed
  ## How it was checked     (commands run and what was seen)
  ## Review                 (who reviewed, blocking findings and their fixes)
  ## Not verified           (what this PR does not prove)
  ```
- Issue body headings: `Milestone`, `Model`, `Depends on`, `What changes`, `What does not change`, `Refs`, `Deliverables`, `Done when`, `Tests`.
- Labels: `blocked` (waiting on another issue or an outside fix), `needs-user` (waiting on the owner). Status is open / closed plus these labels.
- Handoffs go in the issue as a comment: branch, commit, what was verified, the next action.
- In PR, issue and commit text, put `@name`, roles and placeholders in backticks unless you mean to notify that GitHub user.

## Review

One fresh-context review per PR. Report blocking findings only (correctness, a broken decision, a missing acceptance criterion, a security problem); preferences are not findings. After fixes, re-review only what changed. No review rounds about reviews.

## Not part of the process

Ceremony: evidence manifests, hashes of logs, checkpoint essays, long prose in issues, PRs or docs. Short and checkable beats long and complete.
