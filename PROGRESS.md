# PROGRESS

Kept by the orchestrator. Current after every merge and before every long wait.

## Now

- Started: 2026-12-28. Repository, labels and issues 1 to 6 created.
- In flight: #6 (opus), on the owner's order (2026-12-29): the causes behind their points on run 15 fixed for every reel, branch `claude/6-calm-and-true`
- Next action: review and merge it, run 17 (sin-cos-circle, run 10's setting) on it, list it for the owner, stop
- Ruling (issue 6): **the owner makes it after watching** (2026-12-29); the orchestrator does not rule. The owner watched runs 4 and 5 and does not accept them: the explanation is muddled and things are missing. Run 1, with thinking, was much better.
- The owner's verdict after watching (2026-12-29): run 10 is really good, run 11 is bad, run 12 is alright, run 13 is alright with a few issues. So the orchestrator's choice of run 11's setting for the two finals was wrong; run 10 had thinking for the plan, the stage, the scenes and the fixes, and not for the look. This is not yet the decision about A and B.
- Order set by the owner (2026-12-29, evening): finish the thinking test (runs 6 to 11), make both briefs at the best setting (runs 12 and 13), then **stop building**. The owner watches the next day and decides about A and B later; B is not built before that, and no later issue is started.

## Real runs (budget 60)

| #   | issue | brief | variant | wall s | tokens in | tokens out | result | folder under `var/runs/` |
| --- | ----- | ----- | ------- | ------ | --------- | ---------- | ------ | ------------------------ |
| 1   | 6     | sky-blue | A, thinking `medium` (`low` for the choice) | 1292 | 61k | 253k | video made; 0 errors, 0 cards, 4 look problems sent back. The fix of s5 painted a blue wash over its own words and no check saw it | `20261228T192606217Z-sky-blue` |
| 2   | 6     | sky-blue | A, thinking `off` in every step | 67, render 30 | 30k | 13k | video made; 0 errors, 0 cards, 2 look problems sent back, one not cured (rays across the words of s3). The pictures do not explain the subject | `20261228T194830049Z-sky-blue-off` |
| 3   | 6     | sky-blue | A, thinking `low` in every step | stopped after 764 | 35k | 166k | stopped by the owner while the scenes were being written; no page. The same setup as run 1 in effect: MiniMax-M3 ignores the thinking level, it is only on or off | `20261228T195240387Z-sky-blue-low` |
| 4   | 6     | sky-blue | A, thinking off, PR #14 (9bc6ad3) | 98 with the render | 41k | 16k | video made; 0 errors, 0 cards, 3 look problems sent back. One place through the whole reel, words never covered. Wrong: two scenes moved the words with their own css, a blue ray on the blue sky, the sun's rays beside the sun | `20261228T200958444Z-sky-blue-r4` |
| 5   | 6     | sin-cos-circle | A, thinking off, PR #14 (9bc6ad3) | 97 with the render | 60k | 12k | video made; 0 errors, 0 cards, 2 look problems sent back. One circle through the whole reel. Wrong: the words swap sine and cosine, the dot starts at the top so no triangle forms, two empty names, a disc over the lines in s4, words moved in s6 | `20261228T201200157Z-sin-cos-r5` |
| 6   | 6     | sin-cos-circle | the owner's experiment: thinking for the plan only | 348 with the render | 43k | 54k | video made; 0 errors, 0 cards, 5 look problems sent back. The plan and all its words are right. The drawing is broken: s1 and s7 paint over the circle, s6 fades it out, the radius lands in the corner in s3 | `20261228T201842856Z-sin-cos-r6-plan` |
| 7   | 6     | sin-cos-circle | the owner's experiment: thinking for the stage and the scenes | 671 with the render | 55k | 254k | video made; 0 errors, 0 cards, 5 look problems sent back. The dot, the radius and the height are drawn right. Wrong: the triangle in s5 and s6 (the plan puts the right angle at the centre), the fraction in s8, another ground in s1 and s9 | `20261228T202503054Z-sin-cos-r7-build` |
| 8   | 6     | sin-cos-circle | the owner's experiment: thinking for the plan, the stage and the scenes | 986 with the render | 61k | 265k | video made; 0 errors, 0 cards, 2 look problems sent back. The facts and the triangle are right, and most scenes show their sentence. s1, s4 and s10 paint their own sheet over the circle, so the first and last scene are empty; the look saw it and sent it to the stage's writer, who could not cure it | `20261228T203623955Z-sin-cos-r8-plan-build` |
| 9   | 6     | sin-cos-circle | the owner's experiment: thinking for the stage, the scenes and the fixes | stopped after about 361 | 7k | 33k | stopped by the owner while the scenes were being written, since the plan needs thinking; no page | `20261228T205301592Z-sin-cos-r9-build-fix` |
| 10  | 6     | sin-cos-circle | the owner's experiment: thinking for the plan, the stage, the scenes and the fixes | 1176 with the render | 62k | 299k | video made; 0 errors, 1 card: s5 thought until the limit of 64k tokens (488 s) and gave no answer. 6 look problems sent back, and the thinking fixes brought the triangle back in s3, s4, s6 and s7. Wrong: the circle is hardly visible, s1 covers it, the right angle in s4 is at the centre | `20261228T205959088Z-sin-cos-r10-plan-build-fix` |
| 11  | 6     | sin-cos-circle | the owner's experiment: thinking for the plan, the stage, the scenes, the look and the fixes | 1522 with the render | 59k | 311k | video made; 0 errors, 0 cards; the circle shows in all 8 scenes. The look thought for 285 s and named 8 problems; the stage and 7 scenes were redrawn. Wrong: s7's height line points up, the 1 in s5 is on the wrong side, s8 lost its triangle | `20261228T211943123Z-sin-cos-r11-plan-build-review-fix` |
| 12  | 6     | sky-blue | final, on the merged code (#15, #16): thinking as in run 11 | 1305 with the render | 40k | 262k | video made; 0 errors, 0 cards, no scene hides the stage. The look named 5 problems; the stage and 3 scenes were redrawn. Wrong: in s1 the white ray turns away from the sun, among eight yellow arrows that nothing explains; s3 shows no rays at all, because its fix reveals the group around the `draw` lines and not the lines, which stay hidden | `20261228T214534242Z-sky-blue-r12-final` |
| 13  | 6     | sin-cos-circle | final, on the merged code (#15, #16): thinking as in run 11 | 2086 with the render | 47k | 493k | video made; 0 errors, 0 cards, the circle shows in all 6 scenes. The look named 10 problems and all 6 scenes were redrawn (837 s). Wrong: in s4 the fix moved the height line by twice its length, so it points up from the dot, and the squares end as one block; the fraction in s5 is not lined up | `20261228T220733813Z-sin-cos-r13-final` |
| 14  | 6     | sin-cos-circle | on the owner's order: run 10's setting on the merged code (#15, #16) | stopped by the owner | 0k logged | 0k logged | stopped by the owner a few minutes in; no page. 0 calls had ended | `20261229T051525026Z-sin-cos-r14-as-r10` |
| 15  | 6     | sin-cos-circle | run 10's setting, with the shared fixes and the second look (#17, #18) | 1918 with the render, about 600 of it lost to 8 dropped connections | 34k | 199k | video made; 0 errors, 0 cards, the circle in all 6 scenes, sine and cosine in two colours, names centred. The look named 2 problems; the second look saw both changed scenes and sent none back. Wrong: in s6 the cosine bar is not centred under the sine bar and the dividing line lies beside them; the upper arrowhead is behind the words | `20261229T060739364Z-sin-cos-r15-shared-fixes` |
| 16  | 6     | sky-blue | run 10's setting, with the shared fixes and the second look (#17, #18) | 1898 with the render, most of it lost to 15 dropped connections | 28k | 123k | video made, but spoiled by the network: 3 of 6 scenes are plain cards (s3, s5, s6: four tries each, all ECONNRESET). Not a result about the setting. Wrong besides: the blue wave of s4 is drawn in yellow, on a sky as blue as it | `20261229T064001208Z-sky-blue-r16-shared-fixes` |
| 17  | 6     | sin-cos-circle | run 10's setting, with the fixes for run 15 | | | | after they are merged, once the connection holds | |

## The owner's runs, for comparison

| brief          | length | wall s | model calls | tokens in | tokens out | check after build     | look     |
| -------------- | ------ | ------ | ----------- | --------- | ---------- | --------------------- | -------- |
| sky-blue       | 20 s   | 754    | 4           | 40,764    | 77,531     | 1 error, clean after 1 fix | revised |
| sin-cos-circle | 30 s   | 961    | 3           | 30,048    | 79,607     | clean, 5 warnings     | revised  |

## Waiting on the owner

| issue | what is needed |
| ----- | -------------- |

## Merged

| issue | PR  | commit | verified |
| ----- | --- | ------ | -------- |
| 1     | #7  | a74575a | CP0: checks green on GitHub for the PR and for `main`; the four checks pass locally; no browser, no secret |
| 2     | #8  | 41968d2 | the four checks pass locally and on GitHub; the reviewer ran the client against a local fake server. Not verified: MiniMax's real events (first real run) |
| 2, D21 | #9 | 0890f6a | the four checks pass locally and on GitHub; each kind of model name gives the right address, key name and header. Not verified: no real call to any service |
| 3     | #10 | 72ec6d7 | the four checks pass locally and on GitHub; the leave-out rule was run on all 452 pieces (109 blocks, 235 components stay). Not verified: no real model has planned or chosen yet |
| 4     | #11 | 378b7e1 | the four checks pass locally and on GitHub; a hand-written three-scene page passes the real HyperFrames check (0 errors) and renders 1080x1920; two review rounds closed six gaps in what scene code may hold. Not verified: no model has written a stage or a scene yet |
| 5     | #12 | 806a623 | the four checks pass locally and on GitHub (22 tests, 3 s); the loop was run against the real HyperFrames check with a fake model; three review rounds. Not verified: no real model has fixed a scene or looked at a still |
| 6, part 1 | #13 | 80ab19a | the render step: 24 tests; real renders of 20 s took 27 to 41 s, and the videos of runs 1 and 2 play |
| 6, part 2 | #14 | 45f722c | causes seen in runs 1 and 2, and `CUTROOM_THINKING`: 26 tests; runs 4 and 5 were made on it (9bc6ad3) and show words never covered and one place through the reel; the pictures and the facts are not good enough yet |
| 6, part 3 | #15 | c61da2d | the plan explains first, scenes that hide the stage are sent back, the words cannot be moved: 32 tests; three review rounds, the last two small changes read by the orchestrator only; on saved scenes it names the three blank scenes of run 8 and nothing in run 1. Not verified: no reel has been made with it yet |
| 6, part 4 | #16 | 114c928 | a call that thinks until the token limit is made once more without thinking, with a note in the log: 33 tests with a fake server. Not verified: no real call has gone that way yet |
| 6, part 5 | #17 | 3624d09 | a second look at the scenes that a fix changed, one more try and no look after it (D22): 34 tests with fakes. Not verified: no real model has made a second look yet; a stage made worse does not go back |
| 6, part 6 | #18 | 082d665 | arrowheads, name boxes and growing parts belong to the page; a shared colour and a line that never appears are sent back: 35 tests; one review, its two blocking findings fixed and that change read by the orchestrator only; HyperFrames' check on copies of runs 10 to 13 found nothing new. Not verified: no model has written with the new guides yet |

## Notes for the orchestrator

- **Issue numbers.** GitHub numbers issues and pull requests together, so from plan issue 7 on the GitHub number differs. Plan number, then GitHub number: 1 to 6 are the same.
- **Merging.** `gh pr merge --squash` writes the account's display name into the public commit (it did for a74575a, PR #7). The owner does not approve sending their name anywhere, so pull requests are merged this way instead: squash the branch into one commit on top of `main` with the repository's no-reply identity, push it to the PR branch, wait for green, fast-forward `main` to that same commit. GitHub then marks the pull request merged.
- **cutroom-v2-dev.** One `git fetch` was run there on 2026-12-28 before the read-only rule was applied to it. It refreshed remote branches only; no file, branch or commit of the owner's changed. Not repeated.
- **How the shared stage is held (#4).** One extra model call draws the shared things and the backdrop. The page holds that drawing once per scene, so a scene can move it but not redraw it, and nothing carries over a cut. Design §3 describes one layer outside the scenes; that is an implementation detail the coder may change. The first real runs must show whether a thing jumping back at a cut is visible.
- **For plan issue 15 (still stretches).** `#pulse`, a 1 px point that paints nothing, jumps once per scene so that HyperFrames does not call a reel of standing scenes broken. A clean check therefore does not prove movement; our own check must ignore `#pulse`.
- **Thinking is off in every real run from run 4 on** (the owner, 2026-12-29). MiniMax's documentation: "`MiniMax-M3` does not support tuning thinking depth and ignores `output_config.effort`".
- **For the owner at the end.** After the fixes that follow the look nobody looks again, so a fix that makes a scene worse is kept unless the check finds an error. A second look at the changed scenes would be a new step in design §3.
- **The plan needs thinking** (the owner, 2026-12-29, after runs 5 to 8). Two variations without it, build and look, and build, look and fix, were dropped from the experiment for that reason.
- **Setting for the two final reels: `all=medium,choose=off`** (the orchestrator, 2026-12-29, by the owner's order to use the best one). Of runs 8, 10 and 11 only run 11 shows the circle in every scene; it is also the slowest.
- **Left for later, not built** (seen in runs 12 and 13): nobody looks again after the last fixes, and two of the faults left in the two final reels (run 12 s3, run 13 s4) were made there; code could find a `draw` line that no tween reveals. A second look would be a new design step, so it is the owner's decision.
- **What the owner disliked in run 13, and the cause found in its code:** (1) the arrows of the axes can hardly be seen: the heads are about as wide as the lines and in the same colour, and the upper one lies on the circle's rim; (2) at 0:13 the sine bar floats: the fix after the look moved it by 456 px instead of 228; (3) at 0:21 sine and cosine are bars of one colour: the stage gave both the same one, and the scene copied it; the fraction bar is also about 70 px off its place, probably since its turning point changes while it is scaled to 0; (4) names are off centre in their boxes: scenes 1 and 4 gave the boxes a width of their own. Fixed for every reel in #17 and #18.
- **The owner on run 15:** good, better than run 13. Wrong: (1) the turn at the start is too fast: a full circle got the one second that every movement gets; (2) at 0:20 the squares of sine and cosine grow to one size and lie on each other, since the plan said "merge", and the formula is never written, since the plan's guide allows only names in the picture; (3) at 0:29 sine over cosine lies on the circle and not below it, where the plan had put it. Being fixed for every reel.
- **For the voice step (M2), from the owner:** the reels are too fast and too short, and explain too little; not a concern now. Scenes that start on spoken words set the pace; the plan's limits of 6 sentences and 10 scenes have to grow with the length.
- **Dropped connections (2026-12-29).** No call of runs 1 to 13 was dropped; 8 of run 15 and 15 of run 16 were (`ECONNRESET`). Calls in flight fell together at one moment, whatever their age, so it is the way to MiniMax and not a call. Windows logged no Wi-Fi event during run 16; whether it is the line here or MiniMax is not known.
