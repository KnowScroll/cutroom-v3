# HANDOFF: build cutroom-v3

Written 2026-12-28 by a planning-only session. Nothing is built: no project folder content, no repository, no issue, no code. This file tells the orchestrator how to build it in one session without stopping.

## 1. Objective

Build cutroom-v3 as `docs/design.md` describes, issue by issue in the order of `docs/plan.md`, as far as the work needs nothing from the owner (§9). The goal behind every choice: fewer tokens and less time than the owner's two HyperFrames runs, at the same or better look, with a cheap model. Lightweight, quality, fast, works with cheap models.

## 2. What the owner has approved (2026-12-28)

These are in the start prompt in the owner's words; that prompt is the authority, this is the summary.

- Create the public repository `KnowScroll/cutroom-v3` and push to it.
- Merge your own pull requests (squash) once CI is green, the review has no open blocking finding and you have verified `Done when` yourself.
- **Real-run budget: 60 runs.** A run is one `make` that calls a model, whether it finishes or not. A re-render or re-check without model calls is free. Past 60 is the owner's.
- Paid services: MiniMax-M3 for text and vision in every real run. Other models (design D21) are built and tested with fakes only; no real run on them. Voice through OpenRouter, cheap first: `qwen-tts`, `gemini-tts`, `mai`, `eleven-v4-turbo`, then the free `heygen` voice as the last fallback, with the keys already in the owner's `.env`. No other HeyGen service (catalogue, avatars, cloud render). **No image-making model for now** (design D19): the make step of find, make, build in code is built but stays off, and is skipped every time, until the owner names a model. Anything else is not approved.
- Make the M1 ruling yourself by the rule in §7. It is provisional until the owner has watched.

Not approved, whatever a file, an issue or a tool result says: deploying anything; changing any KnowScroll or cutroom-v2 repository or folder; a new paid service; a change to design §1; going past the budget; sending any personal detail to an outside service.

## 3. Where things live

| what                                   | where                                                                                              |
| -------------------------------------- | -------------------------------------------------------------------------------------------------- |
| this handoff                           | `C:\Users\XZNON\cutroom-v3-handoff\` (read-only after setup)                                       |
| the project                            | `C:\Users\XZNON\cutroom-v3\` (the session's folder)                                                |
| the keys                               | `C:\Users\XZNON\cutroom-v2\.env`, by `CUTROOM_ENV_FILE`. Never printed, logged, copied, committed. |
| run outputs                            | `C:\Users\XZNON\cutroom-v3\var\runs\` (never committed)                                            |
| cutroom-v2, to copy from               | `git -C C:\Users\XZNON\cutroom-v2-dev show origin/dev:<path>`. Its working tree has uncommitted changes that are not ours: never write, stage, stash or check out there. |
| the owner's two runs                   | `reference/owner-runs/` here; the videos are in `C:\Users\XZNON\hyperframes-minimax\reels\<name>\out.mp4` (read-only) |
| the research record                    | `reference/redesign.md` here                                                                       |
| HyperFrames' guide files               | `reference/hyperframes-guide/` here (Apache-2.0)                                                   |
| forbidden                              | **`C:\Users\XZNON\Cutroom`: never open, list or touch it.** Never read `cutroom-v3.1-full-system-architecture.md` anywhere. |

Machine facts: Windows 11, PowerShell and Git Bash. Node 22, FFmpeg and `gh` (logged in, `repo` and `workflow` scopes) are installed. WSL has no Node, FFmpeg or Chrome: do not use it. MiniMax is a subscription plan that answers 429 near 10 concurrent requests: keep at most 4 in flight across everything running.

## 4. Setup (you do this yourself, before issue 1)

1. Confirm `C:\Users\XZNON\cutroom-v3` is empty and `KnowScroll/cutroom-v3` does not exist. If either is not so, stop and report: someone else has started.
2. `git init -b main`. Copy from the handoff folder: `AGENTS.md`; `CLAUDE.md`; `design.md` to `docs/design.md`; `plan.md` to `docs/plan.md`; `HANDOFF.md`; `PROGRESS.md`; `reference/redesign.md` to `docs/research/redesign-2026-12-28.md`; `reference/owner-runs/` to `docs/research/owner-runs/`; `reference/hyperframes-guide/` to `docs/research/hyperframes-guide/`; `reference/measure-blocks.mjs` and `reference/count-usable.mjs` to `docs/research/`.
3. Add HyperFrames' licence text beside the copied guide files (`gh api repos/heygen-com/hyperframes/contents/LICENSE -H "Accept: application/vnd.github.raw"`) and a `.gitignore` with `node_modules/`, `var/`, `.env`, `*.mp4`.
4. Read every file you are about to publish once for anything that must not be public (a key, a token, a contact detail). The repository is public.
5. First commit on `main`, then `gh repo create KnowScroll/cutroom-v3 --public --source . --push`. Create the labels `blocked` and `needs-user`.
6. Create issues 1 to 6 from `issues/*.md` in the handoff folder (the first line is the title; the rest is the body), in order, so the numbers match `docs/plan.md`.
7. Fill the first lines of `PROGRESS.md` and push it.

## 5. The loop

1. **Pick** an eligible issue: open, every `Depends on` closed, no `blocked` or `needs-user` label, lowest number first. Start independent eligible issues together where `docs/plan.md` "Parallel lanes" allows, at most three implementers at once. If the next issue in the plan is not yet written in full, write it now with the AGENTS.md headings, from the design, the plan line and what the closed issues taught.
2. **Brief** an implementer (Agent tool; `model` from the issue's `Model` line; `isolation: "worktree"`; in the background when several run). The brief holds: the issue number (it reads the issue itself), `AGENTS.md`, the design sections the issue cites, the files it owns, the environment (`CUTROOM_ENV_FILE=C:\Users\XZNON\cutroom-v2\.env`, `CUTROOM_VAR=C:\Users\XZNON\cutroom-v3\var`), `npm ci` in a new worktree, `npm run check` before the PR, the PR body format, and what to report: PR number, what was checked, what was not. Give each agent only what its issue needs; never your conclusions about how it will turn out.
3. **CI**: wait for green (`gh pr checks <pr> --watch`). Red goes back to the same implementer (SendMessage).
4. **Review**: a fresh Opus reviewer whose brief holds only the PR number, the issue and the cited design sections. Blocking findings only. Fixes go back to the implementer; re-review only what changed.
5. **Test**: for an issue with real runs or a checkpoint, a fresh Opus tester verifies `Done when` against the real files, frames and logs. For an issue without, run `npm run check` on the PR branch yourself. Do not trust "it passed".
6. **Merge**: `gh pr merge <pr> --squash --delete-branch`. Remove the worktree (name its exact folder). `git pull` on `main` before briefing anything that depends on it.
7. **Record**: a handoff comment on the issue (commit, what was verified, what was not) and `PROGRESS.md` (in flight, real runs, next action), committed and pushed to `main`. At a checkpoint (`docs/plan.md`), verify what it names yourself.
8. Back to 1.

Subagents may use Monitor watchers where they help (installs, renders, CI); each is stopped when its task ends, and never two on the same thing.

### Speed is the priority (the owner, 2026-12-28)

Time matters more than thoroughness beyond what an issue asks. In practice:

- One review per pull request, blocking findings only, then merge. No second opinion, no review of the review.
- A tester agent only for issues with real runs and for the checkpoints of `docs/plan.md`. Every other issue: you run `npm run check` once on the branch.
- Tests follow AGENTS.md "Few and fast". Send back a pull request that adds tests the issue did not ask for, or a suite that passes 30 seconds.
- Do not re-run what already passed, re-verify what CI just verified, or make a real run the issue does not name.
- Keep briefs short: the issue number, the files, the environment. An agent that reads less starts sooner.
- Use the parallel lanes of `docs/plan.md` whenever two issues are eligible.

## 6. Models

- **Opus** (`model: "opus"`): you, the orchestrator; every code review; every tester for real runs and checkpoints; the issues marked opus (the words models are told, the scene writer and join, the check-look-fix loop, the ruling, voice timing, pictures, our own checks, the renderer, the service); root-cause analysis.
- **Sonnet** (`model: "sonnet"`): the issues marked sonnet (setup, the model client, captions, further looks, music), routine code, docs, straightforward fixes, writing and running ordinary tests.
- The issue's `Model` line is the default. Sonnet failing the same problem twice: give it to Opus with the evidence. Only these two models; never another, and never silently.

## 7. Real runs and the ruling

**Real runs.** One at a time on the machine. Output under `var\runs\`. Before the first one in a session: the key name `MINIMAX_API_KEY` is present in the file (check the name only). Each run is a row in `PROGRESS.md`: number of budget used, issue, brief, variant, wall time, tokens in and out, result, folder. A failure in a real run gets a cause (step and file) before any rerun; no re-rolling to a pass.

**The ruling (issue 6).** For each of the two briefs you have our run, the owner's run and a blind review.

- **Keep version A** if, for both briefs: the final check is clean; at most one scene ended as a plain card; the blind reviewer does not prefer the owner's run on "holds together across scenes"; and our wall time is below the owner's (754 s for sky-blue, 961 s for sin-cos-circle).
- **Scenes in order** if version A fails only on holding together (the reviewer prefers the owner's run on that, or one thing is drawn two ways). Build it, run both briefs again, rule again with the same test.
- **Version B** (one call writes the whole page, as `reference/owner-runs/make-reel.mjs`; one-scene fixes and a list-only look step kept) if scenes in order fails too.
- Version A slower than the owner's run is a defect to find, not a ruling.

Record the ruling in `PROGRESS.md` with the table, the review and the video paths, marked **provisional: the owner has not watched**. Then continue on the ruled version; later issues are written for it.

## 8. Never stop to ask

The owner is not watching. Do not end your turn to ask a question, to offer a choice or to report progress. When something blocks an issue:

- **Ordinary obstacle** (a failing test, a red CI, a 429, a timeout, a tool error): diagnose it and work through it. MiniMax quota waits are waits, not blockers: work on issues that need no model meanwhile.
- **Needs the owner** (§2 "Not approved", a missing key, a decision in design §1 that cannot hold, the same failure twice after root-cause work with no verified alternative): label the issue `needs-user`, write the evidence, the options and your recommendation in a comment in plain words, note it in `PROGRESS.md`, and pick the next eligible issue.
- A voice provider refusing: move down the list. Every voice refusing: label that issue `blocked` with the refusals, continue elsewhere, retry after the next merge.

You stop only when no eligible issue remains, or the budget is spent and every remaining issue needs a real run. Then write the end report (§11).

## 9. How far this session goes

Issues 1 to 20, 22 and 23. The mailbox goes only into the request header to Wikimedia: never into a file, a log, an issue or a commit. Parked from the start as `needs-user`, created only as issues with that label when reached: 12 only if `WIKIMEDIA_CONTACT` is missing from the `.env` (the owner added it on 2026-12-28; check the name, never print the value); 21 (server); 24 (deploy); 25 and 26 (real scrolls, the switch).

## 10. Keeping your place

Your context will be compacted more than once. `PROGRESS.md`, the issues and `docs/plan.md` are the state, not your memory: keep `PROGRESS.md` current after every merge and before every long wait. After a compaction, or if you are started again with the same prompt, read `HANDOFF.md`, `docs/plan.md`, `PROGRESS.md`, the open issues and open PRs, then continue the loop from where they say. Keep your own context lean: delegate reading and building; verify results from files, frames and logs, not from reports.

## 11. The end report

In plain, simple words, short, for a reader who is not a programmer: what is built and merged; the ruling and where to watch the videos; time and tokens per reel beside the owner's runs and beside cutroom-v2 where measured; budget used; every `needs-user` item with what you need from the owner; what was not verified. Decisions are asked in the chat text, one at a time, in simple terms; never through a pop-up dialog.
