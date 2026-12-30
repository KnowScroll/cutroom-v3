# AGENTS.md

Rules for every agent working in this repo. Motto: **Lightweight. Fast. Simple.** The owner's word in chat wins over this file.

cutroom-v3 turns a request into a vertical reel: a cheap model plans it and writes each scene as HTML with a GSAP timeline, code joins, checks and renders it. Decisions: `docs/design.md` (source of truth). Order: `docs/plan.md`. Status: GitHub issues. The orchestrator's guide: `HANDOFF.md`. `docs/research/` is a record, not rules.

## What matters

- **The explanation.** A reel is good when a person who watches it understands the subject. It starts with the plan, which says exactly what happens, how and when. A clean check does not prove it; the owner judges by watching.
- **Few tokens, little time, a cheap model.** Every word in `guide/` is paid for in every call: it stands there because HyperFrames' skills have it or because a fault was seen.
- **Unclear what to do? Do what HyperFrames does** (design D12, D23), in code and in what the models are told: copied or written after theirs, never through its package. Nothing of it is dropped quietly: whoever leaves a part out, or takes out one we had, changes its row in `docs/research/hyperframes-list.md` with the reason and says so in the report, so that the owner is told.
- **Build the smallest thing that works.** Nothing for a future nobody asked for: no plugin systems, no generic job frameworks, no wrappers around one call. No helper, type, option or file with a single use, unless it makes the code easier to read. Two similar places may stay two; share at the third.
- **What is a setting** (the owner, 2026-12-30; design §9): what somebody who runs cutroom would change, such as the model and the thinking level of a step. Any other number is a named constant with its reason beside it, or stands in the look file (sizes, colours, movement). When in doubt, no setting.
- **Fix a repeated mistake as high up as it goes:** in the code or a type, then in the lint or `scripts/guard.ts`, and only last as a line here.

## Start with the task

- Read your issue (`gh issue view <n>`), the design sections it cites, and the files it names. Do not load whole documents or the whole tree when a section will do.
- Decisions (design §1) are not yours to change. Implementation details are. If the issue conflicts with the design, or the design cannot work, stop and report it to the orchestrator with evidence; do not route around it.
- Stay in scope: the issue's "What changes". Note anything else you find in your report; do not fix it.

## Protect the machine and the secrets

- The keys live in the owner's existing `.env`, named by `CUTROOM_ENV_FILE`. Never print, log, copy or commit it or any key; read it with `node:util` `parseEnv`; never pass a key to a child process. The repo is **public**.
- Never commit `var/`, `.mp4` files, run outputs, `node_modules` or any GSAP file.
- **Never open, list or touch anything under `C:\Users\XZNON\Cutroom`.**
- **Read-only folders:** `C:\Users\XZNON\cutroom-v2`, `C:\Users\XZNON\cutroom-v2-dev`, `C:\Users\XZNON\cutroom-v2-worktrees`, `C:\Users\XZNON\hyperframes-minimax`, `C:\Users\XZNON\hyperframes-deepseek` (there never open `ask.mjs`, which handles a key). Take a cutroom-v2 file with `git -C C:\Users\XZNON\cutroom-v2-dev show origin/dev:<path>`; never write, stage, stash, check out or run anything there.
- Kill only a PID you started; kill its whole tree (`taskkill /PID <pid> /T /F` on Windows), since the renderer starts Chrome. Never `pkill`, `killall` or kill by pattern.
- This computer runs short of memory: one render at a time, and a limit on count and time for every loop you write to try something.
- Real runs cost quota: only where the issue or the owner names one, by the `real-run` skill.
- Never `npx` a bare package name (a public npm package called `cutroom` exists); use `npm exec --no-install` or `node src/cli.ts`.
- No personal detail (a name, an email, a contact) in any request to an outside service. The one exception: the value of `WIKIMEDIA_CONTACT` in the request header to Wikimedia, read from the key file and never written to a file, a log, an issue or a commit.

## Code

- Strict TypeScript in `src/`, `test/` and `scripts/`. Node >= 22.18 runs `.ts` directly (type stripping): erasable syntax only (no `enum`, `namespace`, parameter properties); import with the `.ts` extension. There is no build step.
- No `any`, `as unknown as`, `@ts-ignore`, `@ts-expect-error`, non-null `!` or `eslint-disable` without the reason why it is safe on the same line (`-- <why>`).
- Validate every outside input at the edge (model answers, checker output, files read back) with zod; trust typed values inside.
- No topic code: nothing in `src/`, `guide/`, `looks/` or `blocks/` names a subject (sky, circle, headphones). A fix is made once, in the shared layer.
- What runs inside the page is not our source: model-written scenes are run output under `var/`, and copied HyperFrames pieces keep their own style, their licence notice and a note of what we changed (`THIRD_PARTY.md`). No lint or type rules apply to either.
- Dependencies: runtime `zod` and `puppeteer-core` (D23). Dev: `typescript`, `@types/node`, `eslint`, `typescript-eslint`, `prettier`. Prefer Node built-ins (`node:child_process`, `node:test`, `fetch`, `node:util` `parseEnv`). A new dependency needs a reason in the PR body.
- Default to no comment. Write one only where the code cannot say it (a measured threshold, a reason a check exists): one line if possible, four at most. Never what the next line does, a heading for a section, or the story of the fix.

## Proof and tests

`npm run check` runs the guard, format, lint, types and tests side by side and names each that fails; it must pass before a PR. The commit hook runs the guard, and format and lint on what is staged; never skip it.

- **Prove every fix, keep few tests.** The proof goes in the PR body: the command and what was seen, a saved run rendered again, or a throwaway test. "Tests pass" is no proof.
- Keep only the tests the issue's `Tests` section names: a fault that could really come back, that nothing else catches, and that would spoil a reel, lose a run, waste quota or leak a key. "None" is a normal answer.
- Add to a test that exists before writing a new one; no new test file for one fix; one test per behaviour.
- Tests check behaviour with real files and processes, not internals, constants, a prompt's wording, a library, or what the types and lint prove. Fakes only at the process and network edge (`test/fixtures/`).
- `npm test` stays under 30 seconds and each test under 2: no sleeps, real timers, network, browser, real model or key. A test that slows the suite or repeats another is removed in the PR that notices it.
- A change to `guide/` names the HyperFrames skill it comes from, or the run and scene that shows the fault. The next real run that is due shows whether it helped; none is made for it alone.
- Never weaken a test, a check or a threshold to get green. Never say a check passed unless you ran it and saw it pass. Do not repeat one that passed.

## Failure handling

- The same approach failing twice: stop. Find the root cause (docs, an isolated test, the evidence) and decide whether it is our code or the technology.
- An unsuitable technology is replaced with a verified alternative, its other uses in the repo are checked, and the decision is recorded in the issue (a dated line in design §1 only if the owner changes a decision).
- No speculative fixes, silent fallbacks, retries that hide errors or temporary patches.
- No re-rolling to a pass: a failure seen in a real run gets a cause (step and file) before any rerun.

## Git and pull requests

- One issue, one branch `claude/<issue>-<short-slug>` from the latest `origin/main`, one PR to `main`. Once green and reviewed it becomes one commit on `main` (how: `HANDOFF.md` "The loop") and the branch is deleted. Nothing deploys from this repo yet.
- The only other direct push to `main` is the orchestrator committing `PROGRESS.md`.
- Commit subject: a plain-English outcome ("Write each scene in its own model call"). Commits end with the attribution lines the session gives you.
- PR body: the headings of `.github/pull_request_template.md`. Issue body: those of `.github/ISSUE_TEMPLATE/task.md`. A few lines under each.
- One review per PR, by the `reviewer` agent: blocking findings only. After fixes, only what changed is reviewed again.
- Labels: `blocked` (waiting on another issue or an outside fix), `needs-user` (waiting on the owner). Status is open / closed plus these labels.
- Handoffs go in the issue as a comment: branch, commit, what was verified, the next action.
- GitHub allows 5,000 requests an hour for all sessions together. One watcher for each PR (`gh pr checks <pr> --watch --interval 30`), several facts in one `gh` call, and after a refusal nothing more until the time `gh api rate_limit` gives.
- In PR, issue and commit text, put `@name`, roles and placeholders in backticks unless you mean to notify that GitHub user.

## Documentation

- Correct what is out of date where it stands. Most changes need no new text.
- `docs/design.md` holds decisions, measured facts and traps that the code cannot show. `PROGRESS.md` holds the present state only. Plans and scratch files stay out of the repo.
- No evidence manifests, hashes of logs, checkpoint essays or long prose in issues, PRs or docs. Short and checkable beats long and complete.
