# cutroom-v3 plan

Order and dependencies. Status lives in GitHub issues; this file does not track it. Decisions: `docs/design.md`.

Issues 1 to 6 were written in full by the planning session and created on GitHub at setup. Every later issue is one line here and is written in full, with the AGENTS.md headings, only when the issues it depends on are closed, because their results change it.

Estimates are agent working time, not promises; none is measured.

## Milestones

| milestone             | ends when                                                                                         | real runs budgeted |
| --------------------- | ------------------------------------------------------------------------------------------------- | ------------------ |
| M0 Setup              | `npm run check` passes on GitHub                                                                  | 0                  |
| M1 First spike        | both owner briefs made the lean way, set beside the owner's runs, and a provisional ruling recorded | 12                 |
| M2 Voice and words    | a voiced reel of the noise-cancelling brief set beside cutroom-v2's on time, cost and look         | 14                 |
| M3 Pictures           | ten subjects from easy to hard pass the picture check                                              | 8                  |
| M4 Our own checks     | the weak points of the owner's two reels are caught by code                                        | 6                  |
| M5 Looks and templates | three looks render one brief; one template added from a reel and one from words                    | 12                 |
| M6 Our own renderer   | the same video without the `hyperframes` package                                                   | 2                  |
| M7 Sound              | music and mix pass the loudness gates                                                              | 2                  |
| M8 Service            | the HTTP contract of cutroom-v2 answers locally                                                    | 4                  |
| M9 Proof and switch   | the owner approves the switch                                                                      | owner's            |

## Issues

| #   | milestone | title                                                                                   | model  | depends on | notes                                                              |
| --- | --------- | --------------------------------------------------------------------------------------- | ------ | ---------- | ------------------------------------------------------------------ |
| 1   | M0        | Set up the project: tools, checks, GitHub Actions                                       | sonnet |            |                                                                    |
| 2   | M1        | Call the model, keep a run log, give the tool a command                                 | sonnet | 1          |                                                                    |
| 3   | M1        | Plan a reel with a shared stage and choose a catalogue piece per scene                  | opus   | 2          |                                                                    |
| 4   | M1        | Write each scene in its own model call and join them into one page                      | opus   | 3          |                                                                    |
| 5   | M1        | Check the page, look at it, and fix one scene at a time                                 | opus   | 4          |                                                                    |
| 6   | M1        | Render, run both owner briefs for real, compare, and record the ruling                  | opus   | 5          | real runs                                                          |
| 7   | M2        | A voice with word times                                                                 | opus   | 6          | starts by verifying which provider gives word times; real runs      |
| 8   | M2        | Scenes start on spoken words; the voice is in the video                                 | opus   | 7          | real runs                                                          |
| 9   | M2        | Captions                                                                                | sonnet | 8          |                                                                    |
| 10  | M2        | Facts and script                                                                        | opus   | 6          | caller-supplied facts first                                        |
| 11  | M2        | The noise-cancelling reel beside cutroom-v2 run `20261223-122346`                       | opus   | 8, 9, 10   | real runs; compares, does not re-run cutroom-v2                    |
| 12 | M3 | Find a real picture | sonnet | 6 | needs `WIKIMEDIA_CONTACT` in `.env` (added 2026-12-28; check the name only) |
| 13 | M3 | The picture order: find, make, build in code, with the library | opus | 6 | no making model is set (D19): the make step is one setting, off, tested with a fake; a subject not found is drawn in code |
| 14 | M3 | The picture check, for found pictures and for drawings | opus | 13 | |
| 15  | M4        | Our own checks: frame fill, subject size, reading time, still stretches                 | opus   | 6          |                                                                    |
| 16  | M5        | The look file and kind-of-reel file format; flat ink complete                           | opus   | 15         |                                                                    |
| 17  | M5        | The glowing space look                                                                  | sonnet | 16         |                                                                    |
| 18  | M5        | The stick figure look                                                                   | sonnet | 16         |                                                                    |
| 19  | M5        | Add a template from a reference reel or from words                                      | opus   | 16         | design first: a short proposal in the issue, then build            |
| 20  | M6        | Our own video maker (#23), pieces (#24) and checker (#25); drop the `hyperframes` package | opus   | 5          | D23: before version B of #6; Apache-2.0 notices kept               |
| 21  | M6        | Benchmark on the real server                                                            | opus   | 20         | `needs-user`: server access and details                            |
| 22  | M7        | Music from the library and the audio mix                                                | sonnet | 8          | as cutroom-v2 does it                                              |
| 23  | M8        | The service: HTTP contract, queue, job folder, resume                                   | opus   | 11         | copied from cutroom-v2 `src/`, adapted                             |
| 24  | M8        | Deploy                                                                                  |        | 23         | `needs-user`                                                       |
| 25  | M9        | Reels for real KnowScroll scrolls                                                       |        | 23         | `needs-user`: the list of scrolls                                  |
| 26  | M9        | Switch KnowScroll over                                                                  |        | 25         | the owner's                                                        |

M7's sound effects are #52, taken forward and built (`src/sound.ts`); row 22 is the music and its levels.

## Parallel lanes

After #6 closes, these lanes are independent: (7, 8, 9, 11), (10), (13, 14), (15, 16, 17, 18, 19). Row 20 comes before them, and before version B of #6 (D23). At most three implementers at once. Real runs stay one at a time across all lanes.

## Checkpoints

| checkpoint | after | what the orchestrator verifies itself                                                                                  |
| ---------- | ----- | ---------------------------------------------------------------------------------------------------------------------- |
| CP0        | #1    | CI green on `main`; `npm run check` passes locally.                                                                    |
| CP1        | #6    | Both videos exist and play; the comparison table is in PROGRESS.md; the ruling is recorded (HANDOFF "The ruling").     |
| CP2        | #11   | A voiced reel plays with the voice in step with the picture; time and cost beside cutroom-v2's run.                    |
| CP3        | #19   | Three looks render the same brief; two added templates each make a reel.                                               |
| CP4        | #23   | A request to the local service returns a reel; `npm run check` green; nothing in cutroom-v2 changed.                   |
