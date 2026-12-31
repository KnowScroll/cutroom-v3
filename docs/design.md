# cutroom-v3 design

Source of truth for cutroom-v3. Written 2026-12-28 from the owner's decisions. The research behind it is `docs/research/redesign-2026-12-28.md` (the record); where the two differ, this file wins. In that record, §3 to §8 describe an earlier pick-and-fill idea that decision D17 replaced.

Tags: **[D]** owner decision. **[M]** measured. **[P]** proposal, not measured. **[R]** from research, not re-verified: check before relying on it.

## 1. Decisions

A change to any line here is the owner's, recorded as a dated line.

| id  | decision                                                                                                                                                                                              |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D1  | No 3D now. 2D and 2.5D first; 3D later.                                                                                                                                                               |
| D2  | Measure the real server before choosing render settings. Its cores and memory are not yet known.                                                                                                      |
| D3  | GSAP is the animation library (see D15).                                                                                                                                                              |
| D4  | No music in the first spike; after that, music as cutroom-v2 does it.                                                                                                                                 |
| D5  | Looks in this order: flat ink, glowing space (`kurzgesagt`), stick figure.                                                                                                                            |
| D6  | A new, separate project: `C:\Users\XZNON\cutroom-v3`, `KnowScroll/cutroom-v3`, public. Working parts are copied from cutroom-v2. The code that runs for KnowScroll is never touched.                  |
| D7  | Wikimedia requests carry a general mailbox, kept in `.env` as `WIKIMEDIA_CONTACT`, supplied by the owner later. Only the name is ever checked; the value is never printed.                                                                                                              |
| D9  | One brief first; later a list from real KnowScroll scrolls.                                                                                                                                           |
| D10 | Pictures, in HyperFrames' order: **find** a real one, else **make** one, else **build it in code**. A real thing (a logo, a place) is found, never redrawn. Our own library from scratch. No HeyGen catalogue. |
| D11 | Code measures. A vision model looks and lists problems. The model that wrote a failed scene fixes it with the exact finding: two tries, best kept, else a simpler scene and a note. No score out of 30. No whole-reel fix rounds. |
| D12 | Lean on how HyperFrames does it and copy its open code (Apache-2.0), keeping its licence file and notices and marking changed files.                                                                  |
| D13 | Our looks stay ours. A template becomes a look file (numbers) plus a kind-of-reel file (story rules).                                                                                                 |
| D14 | A system is needed to add templates from a reference reel or from a description. Not designed yet.                                                                                                    |
| D15 | Blocks copied from HyperFrames keep their GSAP.                                                                                                                                                       |
| D16 | What each model is told follows HyperFrames' skills, cut down (§7). Constraints for everything: lightweight, quality, fast, works with cheap models.                                                   |
| D17 | **The model writes the scene code, as HyperFrames does.** Lean version first (§3); then scenes written in order; then one model writing the whole page (§4).                                            |
| D18 | Every HyperFrames block and component that can run is offered, found by word search per scene (§6). Left out by rule for now: pieces that need a graphics card, 3D, and pieces that need media we lack. (2026-12-30, owner) **Of these only the pieces that help to explain are offered**: charts, counters, diagrams and the like. Changes of picture, moves of the camera and how words appear are ours, after HyperFrames' rules and timings (its 44 effects on type are still offered until the owner has decided on them); backgrounds are drawn for each story. Overlays and screens are not offered for now, and nothing stands in their place. Nothing is deleted from `blocks/`: what is skipped is a list of tags in the settings. |
| D19 | (2026-12-28) **No making model is set today, so the make step is skipped every time** and the order runs find, then build in code. The step stays in the design and in the code as one setting; it turns on only when the owner names a model. A picture or drawing that passes its check is kept in the library. |
| D20 | (2026-12-28) Voice, cheap first, through OpenRouter: `qwen-tts`, `gemini-tts`, `mai`, `eleven-v4-turbo`, then the free `heygen` voice as the last fallback. No other HeyGen service. |
| D21 | (2026-12-28) **The model is a setting, not a fixture.** `CUTROOM_LLM_MODEL` as in cutroom-v2: unset is MiniMax-M3; an id with a `/` is an OpenRouter model (DeepSeek and others); `claude-haiku-5-5` or `claude-sonnet-5-6` is Claude on Anthropic's API. A new model is one line in a price table. Nothing in the guide, the checks or the code may depend on one model's habits. |
| D22 | (2026-12-29) **A second look after the last fixes.** The look model sees once more only the scenes that the fixes changed, before and after. A scene that a fix made worse goes back to its writer once more, one try. No review after that. |
| D23 | (2026-12-29, owner) **Nothing runs through the HyperFrames package.** The video maker, the stills, the checker and the ready-made pieces are our own code in this repo, copied from HyperFrames where we need it (D12) or written after it. Where it is unclear what to do, we do what HyperFrames does. This comes before version B. puppeteer-core drives Chrome, as in HyperFrames and cutroom-v2. |
| D24 | (2026-12-30) **The script comes first.** It says exactly what is seen, where, when and how it moves, so that a builder has nothing left to guess. Two calls write it: the story, then its picture, which cannot change the story. Every scene is a timeline of steps from a closed list. Code works out every state of it, checks it with numbers and draws a sketch of it before anything is built. What is wrong with a call's answer goes back at most twice: once for its form or for what cannot be built, once for what a viewer would miss. No step waits for a person. (2026-12-30, owner) Of a story with figures about 11 small calls write the script in place of the two: they find the story, check its logic and its facts, cast it and give it its words. A diagram keeps its two calls. |
| D25 | (2026-12-30) **The reels run everywhere, KnowScroll included.** Every word, name, formula and main thing stays inside what TikTok, Instagram Reels and YouTube Shorts all leave free: y 288 to 1248 and x 120 to 888, below y 840 only to x 780. Outside it there is only the place behind. The numbers stand once, in the look file. (2026-12-30, owner) Of a figure the face, the hands and what it does stay inside; its legs and the ground may go below. |

D8 (a separate free-code lane as a second step) was replaced by D17.

## 2. What it is

A request becomes a vertical reel (1080x1920, 30 fps). A cheap model writes its script and then each scene as HTML with a GSAP timeline; code joins the scenes into one page; the page is rendered by seeking the paused timeline frame by frame in headless Chrome.

Evidence it rests on **[M]**: the owner's two reels made by one MiniMax-M3 writing a whole page (`docs/research/owner-runs/`). 20 s and 30 s, silent: 12 min 34 s and 16 min 1 s, about 78,000 output tokens each. Planning took 18 to 55 s; writing and rewriting the page took 11 to 14 minutes and over 90% of the output tokens. Each fix and the look step rewrote the whole page (16,412 to 31,281 output tokens each). Both passed HyperFrames' check in zero or one fix round. Weak points in the videos: the lower half of the frame empty, the subject small, a dark void look, a hard mechanism drawn as a tangle.

## 3. The pipeline (version A)

| step            | who                          | what                                                                                                                                                              |
| --------------- | ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Script       | two model calls for a diagram, small ones for a story with figures | The story, then its picture: the things, their points and every step with its second (D24, below). What the checks still find after one return each is logged and shown, and the reel goes on. |
| 2. Draw and choose | a few small calls for each thing, one look; beside them one small call | The place and every object is drawn by calls of its own (below). At the same time, per scene, a word search of the catalogue (§6) with what the viewer reads from its steps returns a few names; the model picks one or `none`. |
| 3. Write scenes | one per scene, together | A scene's writer gets its sentence and words, what is on the page and a still of it, its steps second by second with their calls, the recipes of these steps only, the chosen piece's source and the page rules; it returns that scene only. |
| 4. Join         | code                         | One page, one timeline, colours and type from the look file. The page puts every thing where the script has it at a scene's start, moves what is made of points, and brings the copies, the names and the formula. |
| 5. Check        | code                         | Findings sorted by scene.                                                                                                                                          |
| 6. Look         | vision model                 | First a stranger, who is told nothing, says what the stills show. Then it lists problems by scene, with that beside the scene's sentence. No marks. Rewrites nothing. After the fixes it looks once more, only at the scenes that changed, beside their stills from before, and lists those that are worse or have something serious wrong (D22). What the script itself fails to show is logged and shown, and sent to no writer. |
| 7. Fix          | the scene's writer, or who draws | Only the failed scene, or the one drawing, with the exact finding. Two tries, best kept; else a simpler scene and a note in the run log. After the second look one try, best kept: only the check runs after it, and no drawing goes back. |
| 8. Render       | code                         | The video.                                                                                                                                                         |

Rules that hold whatever the implementation:

- A scene writer never sees or rewrites another scene. A fix never rewrites the page.
- At most 4 model calls in flight (MiniMax answers 429 near 10 concurrent requests).
- Every model answer is validated at the edge with zod; an answer that does not parse is a finding for a retry, never patched silently.
- Deterministic page: no `Math.random`, `Date`, timers, `requestAnimationFrame`, `fetch`, CSS transitions or `@keyframes`.
- The run log records, per step: seconds, input tokens, output tokens, stop reason, and for each scene its tries and findings.

Implementation details (the coder may change them, the rules above stay):

- A scene is three parts: markup for one full-frame `<section>` whose ids start with the scene's id, CSS scoped under that id, and the body of a function that adds tweens to the one timeline at absolute times inside the scene's window.
- The shared stage is a layer outside the scenes. A scene may tween a shared element; it never redefines one.
- A scene's writer gets the stage as a list of ids, places, colours, movable parts and their joints, and as a still when its model reads pictures; not as markup: in runs 4 to 6 it copied the markup into its scene.
- What code can tell for certain about a picture (the place or the stage hidden, a thing of the stage drawn again, a shape in the colour of its ground, a turn around the wrong point, an object outside its box, a movement too fast to follow: `src/picture.ts`) goes back to the writer once and never costs an answer that can be used. Of two versions with as many errors the one that does not hide the stage stays, then the one with fewer findings of the check and the look, then the one with fewer such faults; what is left at the end is a note in the log. What the look finds wrong with a stage that a scene lies over goes to that scene's writer too.
- The page contract and hard rules start from `BUILD_SYSTEM` in `docs/research/owner-runs/make-reel.mjs`, which is proven on two runs.
- Look frames are taken per scene, not at fixed intervals, which landed mid-entrance in the owner's runs: two large ones at its hold (60% through and just before its end), and as small as on a phone one 0.3 s after its picture stands (`landsAt` in `src/ways.ts`), one right after a change to another picture and three on the way of its main step (#51). They add 1.4 to 2.1 s to a look at a 30 s reel **[M]**, and about 10,000 input tokens to it by the usual count; the stranger's question sends all of them once more. It is asked once and for 20 s at most; then the look goes on without it.

### The script (D24)

`node src/cli.ts script "<brief>"` finds a story, makes its script, checks it, draws it and stops. `make` does the same without the sketch (a start of the browser that nobody waits for) and goes on to the video; `make --plan <plan.json>` takes one that is there, of either kind.

A script is of one of two kinds. A **story with figures** has people, animals or things that act in places. A **drawing**, one diagram that grows, is only for what explains itself by its exact lines and sizes: geometry, a measure, a machine. The story below is found for both; `reel.story.kind` names one kind, and `drawing` skips the search.

#### A story with figures

- `src/tale.ts` has the form and the calls. `idea` gives the facts, five ideas, three storylines and the one it takes. `logic` and `facts` check that one side by side, each without knowing who wrote it; what they find goes back once (`idea mended`). `cast` gives who, where, and who stands where at both ends of each scene. Then all at once: `acts`, a call for each scene, gives the steps that lead from its start to its end, and `words` a few versions of all lines, of which code takes the one that fits best. `idea.json` keeps what was found, and the sketch page has a line for each storyline, taken or not, and for both checks.
- `facts` knows only what its model knows. No source is looked into.
- Nobody writes a number. A spot has a name (`left`, `behind right`, `high middle`), a figure a size word, and `src/stand.ts` works out every box from the numbers in the look file (`figures`): the ground at y 1560, one alone 880 px high, two about 760 across, a row behind smaller and higher, a held thing in a hand of its holder and below his face. Within that it searches, always with the same result: all as large as one picture allows with every face and hand in the free part and no face covered by more than `hidden`, each as near to his spot as he can be, in the order that the spots say. In the biggest scene its main one is the largest of the reel: the others step back first, and only then he, and all of the reel with him, is less large. It asks this at the start of every scene and after each of its steps, and takes a picture a little less large (`steady`) where then nobody has to step aside for a step that is not his. What it cannot solve is a finding that names a spot that works.
- A step is one of `come`, `go`, `leave`, `become` (another mood), `act` (a deed in words, which ends as it began) and, of the camera, `push`, `pull` and `shake`. A new picture whose first step is a `push` begins near, and near a figure the camera shows its face and hands, not its legs. Its writer says no second and no place. `pacedBy` in `src/acts.ts` says when each begins, from `motion.acts` in the look file: while the one before is still under way, or once that is over where it answers it; never before all earlier steps about the same one are over, and after every deed there is time to take it in; in the biggest scene the main one's step waits for a moment of stillness. The time left over is spread between the steps. Steps that cannot be done, or do not lead to the end that `cast` gave, go back once; without an answer code takes the plain way from the one end to the other, spread evenly, with one more deed of its main one where nothing would happen for longer than 3 s. A scene written by a model in which that is so, or which has no time for its steps, is a finding. Where a picture goes on that was left near, `withWholes` writes the `pull` into the story, as `withBack` does for a drawing.
- How somebody acts is for the scene's writer to say (D17): by calls on his parts, or by short lines that code makes into calls (`act.reach`, `act.pose`, `act.nod` and so on: `src/cast.ts`, `src/acting.ts`; numbers in the look file under `motion.acting`), after HyperFrames' `character.md` and `mascot-rig`. For a deed of which he wrote nothing there is a nod, or a squash of what has no head. Breath, blinks and the other face of a `become` are the page's: faces change while the lids are shut, so no frame has two or none. An arm stays in the free part and off every face. What somebody holds (`holds` in the script) lies in groups that get the movements of his body and of that hand, and goes along in a `carry`.
- A number is one of the cast, of the size `number` (#50, `src/count.ts`; numbers in the look file under `number` and `motion.count`): no model draws it, the page writes it over the words that are its `look`, and its moods are what it shows. A `become` counts, one text for each frame, and the last is what the plan has to the letter. It counts only where both are written alike, or from 0. A number that no fact says, by figures, sign and unit, is a fault: such a story does not go on. Only a story has this.
- A scene may change the light of its place (#50, `src/light.ts`; colours in the look file under `lights`), after HyperFrames' colour flood: a plain colour goes over the place in 0.4 s, behind everybody. The plan says the light at both ends, the step `light` when; a place keeps its light until a scene changes it, which code works out as the plan is read.
- `scriptOf` turns all of it into a script like that of a drawing: everybody a thing with a box, every step with its seconds and its place in px, and whoever makes room or comes nearer a `move`. Who has to be elsewhere while he is on his way is sent there instead: one movement, one end. What only such a script has (`become`, `act`, sides, `order`) is a form of its own in `src/script.ts`, which no model is asked for. The page, the calls of its scenes, the sounds and the sketch know that form only.
- `ground` alone decides whether legs go below the free part (D25): at 1248 nothing of a figure leaves it.
- `src/tale-check.ts` has the checks on names, the seconds and the ways. The seconds come from the words to be read and from how much changes, counted from when the picture stands (`landsAt`). Whether a `way` can be taken is asked in `src/ways.ts`, for both kinds of script. A `way` from picture to picture that is missing or cannot be done is worth no call: somebody who is in both pictures is carried over or the new one slides in, whichever there was less of, each slide from another side, with a note in the log. That the ways of a reel are of too few or too many kinds (3 to 5) goes back only together with something else.
- A mood is a state and never nothing: one file has all of them, each part that differs once for each, or in the simpler form the whole drawing (below, "The drawings"). `Standing.mood` of the script says which one is seen.
- The ground of each place begins `over` px above the highest feet of all who stand there (`groundOf`), and its description says that number: so nobody hangs in the air.
- From here on a story is built like a drawing. The look is told the places, whom each figure stands for and its moods.

#### A drawing

- `src/script.ts` has the form and the two calls. Every place has a name in `points`: a pair of px, a place on a circle in degrees, or as far across as one point and as far down as another. A thing is made of points, so what belongs together cannot come apart by a wrong number. What is there many times alike is one thing with `times`, turned `around` a point or each `by` so much further on; `eachOf` in `src/states.ts` has the points of every one of them, `formOf` the one path of all. They come and move together: `stagger` is for several things. Ids and starts are worked out.
- The steps are `appear`, `draw`, `move`, `turn`, `travel` (a point goes, and all that is made of it follows), `copy`, `point-out` and `leave`. Each has its second, its length and what the viewer reads from it.
- A scene goes on with what the last one left. `src/states.ts` works out how everything stands after each step; nobody writes it. Of steps that end together a `travel` is first, so what rolls turns around where its middle then is. A thing that has been turned goes another way than a point of it that travels later: that is a finding.
- What a step brings in (`appear`, `draw`, `copy`) is not there before that step, whether `first` names it or the scene before left it: the form takes it out of the start of its scene. Only what an earlier step of the scene uses stays, so a thing can leave and come back.
- `src/script-check.ts` has the checks. An answer goes back at most twice, and never twice for the same kind of thing: its form, what cannot be built, what a viewer would miss. The last never costs an answer that can be used, and of two such answers the one with less wrong is kept. At most ten of what a viewer would miss go back at once, what breaks a scene first (nothing seen, the main thing too small, outside the room); the log has all of them. What is short by 0.25 s or less does not go back by itself. A script that was given (`--plan`) is held to `reel.fewestScenes` and `reel.mostScenes` too, of either kind. Each finding has a plain line and one with the numbers that would be right.
- `src/room.ts` works out from the look file where words, formula, names and picture may lie (D25). The prompts, the checks and the sketch take every number of it from there.
- `src/sketch.ts` draws every scene at its start and after each step with the reel's own page, from the script alone and without a model: `script.html`, which needs nothing beside it, `script.png` and `sketch/`.
- The page owns what a builder could only get wrong (`src/follow.ts`, `src/page.ts`): how each thing stands at a scene's start, what is made of points at every frame of a `travel`, copies, names and the formula. What turns around a point on its way lies in a group that goes with the point, so its given call turns around one place. A name stands nearer to its own part than to that of another name, or has a line to it and no other part nearer. That line ends at the edge of the part, never on a face, and a name right beside its part has none. The drawing of a thing of points is one path without a form.
- A scene that starts another picture may say how it comes in, its `way` (#50, `src/ways.ts`; numbers in the look file under `motion.ways`): `cut`, `slide`, `dive` into a thing or `pull-out` of one, `open` (the new picture opens as a circle out of a thing of the old one) or `carry` (a slide in which a thing that is in both goes straight from its old place to its new one; all else is cut at the edge of its own picture). The change lies in the first part of the new scene, over the last state of the old one, so no second of the script moves. Each of the two then has its place in a layer of its own, and `places` gives a reel several.
- The camera is three steps of a script (#50, `src/camera.ts`; numbers under `motion.camera`): `push` to a thing, as near as it still fits the room and never past the frame's edge; `pull` to the whole; `shake`. Of a few scales and places it takes the nearest at which the frame and the words cut no other object through its middle, once the steps are over that have begun by then. The page moves one layer with all but the words, the names and the formula; a name is seen only while its thing is in sight. The look is told which stills are near, so that a cut edge is not mended. Where a picture goes on that was left near, code writes a `pull` into the saved script (`withBack`), with a line in the log: nothing moves that the script does not say.
- The renderer's pages start in the middle of a reel, and GSAP loses a `transformOrigin` that stands only in the "from" of a call once it has gone back in time: a zoom around a point is written as a shift and a scale.
- The model writes the movements (D17). `src/moves.ts` works out the calls of each step from `src/states.ts`; they fill the recipes that the scene's writer gets (`guide/moves.md`), as HyperFrames gives the builder of a frame the recipes that its frame names. A call on a thing of the script has to be one of these, with its target, second, length and end; its ease is free. Another one, or one that is missing, goes back with the right line. Parts inside an object and what a scene draws itself are its writer's.
- The page writes the words (#50), as it does the names: their place, their type and how they come in. The entrances stand in the look file under `motion.words`, after HyperFrames' `motion.md`. In a reel with places four take turns: each word out of a blur, each wiped open, from faint to ink, the whole line out of a blur. Any other reel keeps one, the drop from above. One word of a line may have a colour of its own (`strong`). The words of the first scene are there at frame 0. Where the picture goes on, the box stays and only the words in it change; after a change of picture they come when it stands.
- The plain card of a scene that could not be written (D11) has the words and these same calls, since what comes later would never be seen without them.
- What the form and the limits rest on is in `docs/research/script-2026-12-30.md`.

### The drawings

What stays on screen is drawn before any scene is written (`src/draw.ts`), as in the owner's reels made with HyperFrames and DeepSeek (`docs/research/drawings-2026-12-30.md`). There a strong agent wrote the descriptions, chose, and said what was wrong; here `describe` and one look do.

1. **Describe** (owner, 2026-12-30: a step of its own, with thinking): one call for each place and one for each object says for an illustrator what it is, its view and pose, where its parts lie, its joints, colours and mood, and what to leave out (`guide/describe.md`). Of one of a cast it is told what it stands for, where its face and hands are counted on, and its moods. That of the first place begins with one line on the medium of the whole film, which every drawing gets, so that all of them look like one hand. The place of a story is described after the four of the owner's reels **[M]** (`guide/place-of-story.md`): 11, 26, 46 and 80 shapes without outlines; two are known by one kind of thing on both sides, three have a ground with a pattern and one has none; the middle is plain, and above y 620 there are at most the boards of a wall. That of a diagram keeps to three to six large shapes (`guide/place.md`), for its lines have no outline to tell them from it. Nobody measures a figure against its place: its ink outline is at least 3.6 : 1 on every ground in the place's own light, and 1.5 to 3.5 under `night`.
2. **Draw**: `tries` calls for each, without thinking, from the same description (`guide/draw.md`). A call names the file it wants, so several files of one hand can be one call later.
3. Code refuses what cannot be used: other elements than plain shapes, typed colours, a part with the id of another thing, a shape it cannot measure or that lies far outside, what does not fit its box. What is without a doubt it puts right: an element that says and holds nothing, one name on a part and on the group in it, the joint of eyes or a mouth far beside them, a pale ground behind a thing that fills its file without it, a shape of a place that has no fill and no line. A bad try costs nothing while another one is good, and no answer ends the run. Each drawing has numbers of its own; the page lays what is really drawn into the box of the script.
4. **One look** at a sheet of all tries, and at stills with the first of each in its place, takes the better one of each and says what to change, at most three notes (`guide/look-drawings.md`); `log.json` keeps both as `picks`.
5. What has notes goes back once with its svg and only these (`guide/draw-fix.md`); when no try can be used, it is asked for once in a simpler form, seen from the front and in one piece (`guide/draw-simpler.md`). Only code looks at it after that: it stays when code finds no more in it than before, and a colour that several parts had and that is gone from all of it is put back, unless a note names the new one. `returns` of the step `draw` counts all of them, also what the check and the look at the page send back later. When the look takes none and the simpler form cannot be used, the best try stays, with a note. What nobody could draw is a plain shape in its colour, and the log, the screen and the sketch page say so. The run ends only when no drawing is there and nothing is made of points.

- Order: all descriptions at once; the tries of a drawing as soon as its own description and that of the place are there; then the look; then the returns, at once. For k drawings that is k + 2k + 1 calls and at most k returns, four waits one after another. Things of the same look and size are one drawing, also when it goes back.
- The choice of pieces runs beside it. Two short starts of Chrome take the sheet and the stills; the second only when the scenes' model reads pictures.
- What is made of points is no drawing: the page has its form, and `src/paint.ts` its colour and line from the words of its `look`, without a call. It also gives each drawing its main colour, one of a cast by the words of what it stands for, and each description is told those of all.
- **Moods** are in the same file and call, as HyperFrames' `mascot-rig` has them and as the owner's reels asked for two states at once: what is seen in one mood only stands in `<g data-mood="glad">`, under the same names in every mood, and an arm that is straight in all of them says how far it turns (`data-turn="glad 140"`). An example in the guide is copied to the digit, so it has no real numbers. So code never has to guess a mood from a name. `Drawing.moods` keeps what a mood lacks and its turns, the svg hides all but the first mood, and `inMood` gives another one. It costs no call and no wait, only about a third more output for a drawing with moods (a guess), and the one look sees every try in all its moods.
- `src/moods.ts` counts what is seen: in each mood every part is there once. A part that a mood lacks is lent by the first that has it, the one in the mood wins over the one outside, and a mood nobody asked for is left out; each is a fault for the one return, and what is still lent then is told in the log and on the page. Where it cannot be told which face belongs to which mood (a mood inside another, a second name for a mouth, shapes without a name beside a face that is not whole), the drawing is refused like any other that cannot be used.
- **Arms** stay inside the viewBox in every mood; raised ones go up and out, clear of the head. One that leaves it goes back with the return, and after that code turns it to the nearest angle that fits, and off the head if there is one. The free part of the frame is not measured again: a raised hand is above y 840, where it is wider to the right, and at the left it is at most some 44 px into an empty margin.
- What can move is a group with an id, and the point it turns around is its joint (`data-joint`). A figure has `head`, `arm-left`, `arm-right`, `eyes` and `mouth`. The writers get both with the ids. A joint where nothing else is goes back.
- `drawings.json` in the run folder holds each drawing as a whole file with the look and the size it was made for, which is also what the library of D10 would need. `drawings/` keeps the descriptions, all tries and the sheets. `script --draw` stops after the drawings and shows them in the sketch page; `--drawings <file>` takes over those whose look, size, moods and ground are still the same. The file is written after every drawing that can be used, so a run that breaks off loses none that is paid for.

### Version B: one call writes the whole reel

`CUTROOM_WRITER=reel` (§9) has one model call write all scenes; the other steps, the drawings among them, are those of version A, and the owner can compare the two on one script (`make --plan <plan.json>`).

- The one call writes every scene, one after another, as HyperFrames has one agent do for a film of up to about six short scenes (`skills/general-video/SKILL.md` §5). It gets the script of all scenes, the finished stage with a still of each scene, and each recipe once.
- The answer comes in parts, `## s1`, `## s2` and so on, each in the form that a call of its own gives in version A. Every part is read, refused, checked, looked at and fixed as there, and one that is wrong or missing is written again alone, never the whole.
- The run folder keeps the one call's answer as it came in `reel.txt`, since every fix writes over `scenes/<id>.json`. An answer that goes back whole is under `refused/`, and `reel.txt` has the one after it.
- `guide/reel.md` has what is told only here. The rules for a scene are the same file as in version A (`guide/scene-rules.md`).
- The call may take 128,000 tokens, its thinking included, or the model's most when that is less; every other call 64,000 (§9, settings). When it fails for good the run ends. It never goes on as version A.

## 4. Falling back, in order **[D]**

1. Version A.
2. Scenes do not hold together (the same thing drawn two ways, a jump where one scene should grow out of the last): write the scenes one after another, each call seeing the scene before it.
3. Still not good: version B, one model writes the whole page, as in the owner's runs. One-scene fixes and a look step that only lists are kept.

The first spike decides, on the owner's two briefs, set beside the owner's two finished videos, which are version B.

## 5. Renderer and checker

The video and the stills are ours (D23), written after HyperFrames v0.8.34:

- `src/chrome.ts` opens the page in headless Chrome, goes to a moment, hides the scenes that are off then and takes the picture. It adds what HyperFrames added without a word: the font (`fonts/Nunito.ttf`), `text-rendering: geometricPrecision`, and GSAP, fetched from the address in the page once per run and kept in memory only. When that fails it warns and leaves the address to Chrome.
- `src/render.ts` has up to six pages take the frames in turn and pipes them into FFmpeg. A frame in which no element changed is not taken again. FFmpeg then looks through the finished file for stretches that are empty (black, or without any edge) or frozen: they are said and logged, and the video stays.
- Fewer pages when little memory is free is our own rule, not HyperFrames': this computer has run short. The same page made twice gives the same frames only with the same number of pages; with another number 23 of 900 frames differed, by 8 of 255 at most **[M]**.
- Three saved 30 s reels **[M]**: 21 to 25 s and 1.8 GB each, with HyperFrames 25 to 31 s and 1.7 to 1.9 GB. No frame differs to the eye.

The check is ours too (#25), copied from HyperFrames or written after it (`THIRD_PARTY.md`), with its limits, codes and words:

- `src/lint.ts` reads the joined page for faults in how its code is written: every lint error of HyperFrames for a fault that a page of ours can have. With an error there the page is not opened.
- `src/audit.ts` opens the page once and measures it at three moments of each scene (`src/inpage/`): script and network errors, texts and boxes out of place, contrast. Eight times a second in between it looks for texts on each other, and it compares small pictures to find where nothing changes for more than 3 s, or in a whole scene. That goes back to the writer only where the script has something happen then; else it is logged.
- `src/movement.ts` asks the page for what the script has happen. As a step ends, 12 points on each of its shapes are asked what lies on top of them. Only where nothing of a thing is on top, two small pictures are compared, with it and without it: when they are the same, nobody sees it. It goes back to the writer who drew over it; what the script itself lays over it is logged. A line has to end at the thing it leads to by the script, within HyperFrames' 32 px. **[M]** 0.05 to 0.6 s a page.
- It also reads the page just before and just after each call starts and ends, and each cut at which the picture goes on: what goes more than 50 px at once, or is there or gone at once, jumps. Inside a scene it is told only when two small pictures beside that moment differ, of the thing alone and of the whole frame, and not when another thing takes its place. A part of a drawing with a joint, which the page has as `data-joint`, has to turn around it: asked from 20 degrees on, and its joint may go as far as HyperFrames' `rotation_pivot_drift` lets a middle go. What the writer's code did goes back to that writer; what the page's own code or a call that the script gives does is a fault of ours, and is logged at most. **[M]** 0.03 to 0.2 s a page, and 0.2 s more for each jump inside a scene. Not found: a jump of a line's dashes, and one where a call that does not swing back begins again.
- That all movements of a reel have one curve is noted in the log only: a writer sees one scene.
- A reel is judged in groups of at most five scenes, with contrast at five moments of each.
- When the model of `fix` reads pictures, a scene's writer also gets the frame at each finding of the check that has a place on it, cut out and enlarged, at most 12 of them. **[M]** 50 ms and, by the usual count, 60 to 700 tokens each.
- After a round of tries `log.json` says under `kept` which version of a scene stayed, and why it is not the last one.
- Left out: HyperFrames' own findings on connectors (they guess, and were wrong on our pages), its lint rules for what our pages do not have, and its advice on code.
- On 18 saved pages it finds the same as HyperFrames **[M]**: in 2.3 to 3.6 s a page (about 1 s more since it compares pictures), where HyperFrames took 11 to 19 s a run, and two runs for a reel of more than five scenes.

Nothing runs HyperFrames' CLI, and its package is not installed.

## 6. The catalogue **[M]**

Counted 2026-12-28 from HyperFrames' `registry/` folder (commit `e3234d1`).

|                                           | blocks    | components    |
| ----------------------------------------- | --------- | ------------- |
| total                                     | 213       | 239           |
| use GSAP                                  | 177       | 238           |
| need WebGPU (a graphics card)             | 40        | 0             |
| use 3D                                    | 41        | 3             |
| ship or play pictures, video or sound     | 24        | 13            |
| left after leaving those three groups out | 109       | 235           |
| longer than a writer takes (40,000)       | 12        | 2             |
| licence unclear                           | 0         | 2             |
| can be offered, and kept in `blocks/`     | 97        | 231           |
| offered to a scene (D18)                  | 30        | 122           |
| median size of an offered page             | 11 KB     | 11 KB         |
| made for a tall frame                     | 12 of 213 | no fixed size |

- Search is HyperFrames' own word match, written after its `localSearch.ts` (`src/search.ts`): local, no model call, no network. It weighs words over all 452 pieces (`blocks/index.json`) and names only offered ones.
- `reel.pieces` in the settings says which are skipped (D18). `notOffered` has the tags or names of each kind: changes of picture, camera, captions, backgrounds, overlays, screens; an empty list offers that kind again. `offeredAnyway` has the tags of what explains and only happens to carry one of those, such as a map or a device that shows a chart.
- The counts after the three groups differ from the first ones (118 and 223): the rule applied also drops `3d-*` tags, and ignores comments and `<img>`. It was applied once, to set `offered` in `blocks/index.json` (`canRun` in `src/catalog.ts` up to `83c9b3e`).
- The scene's plan line is the query. Only the chosen piece's source goes to that scene's writer.
- Never send HyperFrames a search-miss report or any feedback.
- To measure in the spike **[P]**: reading one piece adds roughly 3,000 to 4,000 input tokens to a scene; 201 of 213 blocks are not tall, so the writer must reshape them and the check must catch it when it does not.

## 7. The guide: what each model is told

HyperFrames' guide (about 1,160 lines) is written for one strong model that reads what it needs. For cheap models it is cut three ways:

1. Anything that is a number goes into code, the look file or a check, not into words.
2. Each step's model sees only its own short slice.
3. What only a person in the loop needs is left out.

| our step    | taken from HyperFrames (`docs/research/hyperframes-guide/`)                    | form                |
| ----------- | ------------------------------------------------------------------------------ | ------------------- |
| idea        | `story.md` §2 to §6, `types/explainer.md`, `pitch-round.md` (the four questions, two improbable ideas), `story-design.md`, `story-spine.md` | `guide/idea.md`     |
| logic, facts | `types/explainer.md`: check the science and the logic of each step; `story.md` §6: the pictures alone tell the story | `guide/logic.md`, `guide/facts.md` |
| cast        | `types/character.md`, `story.md` §5, `motion.md`: worlds, ways caused by what is on screen, the biggest moment once | `guide/cast.md`, `src/stand.ts`, checks |
| acts        | `types/character.md`: each action one read, the action fast and then its reaction held, head and eyes lead; `motion.md`: movements overlap, a pause before the payoff | `guide/acts.md`, `src/acts.ts`, checks |
| words       | `story.md` §6: read alone they tell the story, 0.3 s a word                    | `guide/words.md`, checks |
| story of a drawing | `story.md`, `types/explainer.md`: one idea, one real example, hook in 2 s | `guide/story.md`    |
| picture     | `types/explainer.md`, `spec.md`, `motion.md`, `types/vertical.md`: the thing itself explains, one drawing that grows, one main movement | `guide/picture.md`, checks |
| movements   | `rules/spring-pop-entrance.md`, `svg-path-draw.md`, `svg-icon-enrichment.md` of its animation skill: one recipe for each step, with the script's numbers in it | `guide/moves.md`, `src/moves.ts` |
| look file   | `spec.md`, `look.md`, `FRAME.md`: every adjective as a number                  | data                |
| motion      | `motion.md`: arriving, leaving, holding, staggering                            | checks, short words |
| tall layout | `types/vertical.md`: safe area, first frame is the thumbnail                   | checks              |
| checks      | `check`: text too small, nothing changing, line too brief, empty first frame   | code                |
| look step   | `review.md`: its questions; list problems, no marks                            | short words         |
| page rules  | `SKILL.md` contract, `format.md`, `runtimes.md`, the GSAP lint rules           | short words, code   |

What is taken and what is left out is listed row by row in `docs/research/hyperframes-list.md`. Nobody is there to pick one of the three storylines, so the model does, with HyperFrames' own rule.

Not taken: the Studio preview loop, brand and launch advice, talking-head overlays, HeyGen's services.

## 8. Looks

A look file holds numbers only: palette, type sizes and weights, line widths, corner radius, the room (D25), the sizes of figures and their ground, motion durations and eases. Code writes them into the page as CSS variables; a writer never types a colour. A colour of the palette may have two tones, `light` and `dark`, for the light and the shade on a drawing: `--hero`, `--hero-light`, `--hero-dark`. They are colours by name like the others, so D5 and D13 stand: the look is still flat, with three to five tones of a colour in an object in place of one. `line.fine` is the line inside a drawing. `drawing` says how much code forgives: how far a drawing may be enlarged into its box, how much of the box may stay empty at each side, how far a joint may lie from what it joins, how far outside a point is a slip (`far`); its `dot` is the width below which a circle is a filled dot, `ground` the part of the frame from which an area of the place is told as a ground, `tone` how much nearer a tone has to be to a colour word than the colour itself. `still`, `cell` and `sheet` are the sizes of the pictures a model looks at. `log.json` has these numbers beside the settings of the run. What changes from film to film is the medium, one line that `describe` takes from the subject (§3) and that flat fills and lines can show. Flat ink is first; it is the look of cutroom-v2's `templates/breakdown-explainer.md`. The seventeen cutroom-v2 templates are the source for later looks; they are read, never edited.

## 9. Models and paid services

- The model is a setting (D21): one for every step, unless a step names its own (below). All four services speak the Anthropic Messages format, streamed, so there is one client. The picker, the price table, the headers and the error reading are taken from cutroom-v2's `engine/llm.mjs` and `engine/llm.d.mts`. Read them from the working tree of `C:\Users\XZNON\cutroom-v2-dev` (its Claude support is not yet on `origin/dev`); never write there.
- The look step needs a model that reads pictures. `CUTROOM_LOOK_MODEL` names it; unset, it is the main model. A model that cannot read pictures is refused for that step at start, not at the first look.
- (owner, 2026-12-29) Thinking is a setting for each step, off by default but for `describe`, `logic` and `facts`, which think on `low` (owner, 2026-12-30): `CUTROOM_THINKING` names the steps that think (`idea`, `logic`, `facts`, `cast`, `acts`, `words`, `plan`, `picture`, `describe`, `draw`, `choose`, `scene`, `fix`, `look` or `all`), each with a level where the model has levels, such as `scene=high,fix` or `all,look=off`. `look` is also the look at the drawings. `plan` is the plan or the story of a script and `picture` the script's second call, which follows `plan` unless it is named. An unknown step or level is refused at start.
- (owner, 2026-12-30) **The settings** are for what somebody who runs cutroom would change, such as the model and the thinking level of a step; not for every number, and not for the look. One JSON file, named by `--settings <file>` or `CUTROOM_SETTINGS`; `settings/default.json` shows every option with its default, and a test holds it equal to the code. It has three parts: `all`, `steps` and `reel`. A step (`idea`, `logic`, `facts`, `cast`, `acts`, `words`, `plan`, `picture`, `describe`, `draw`, `choose`, `scene`, `fix`, `look`) takes each of `model`, `thinking`, `tries`, `returns`, `maxTokens` and `thinkingLimit` from its own entry, else from the file's `all`, else from the defaults; `picture` thinks as `plan` does where nothing is said of it. `reel` has the seconds, the fewest and most scenes, the story (its kind, how many ideas, storylines and versions of the words, the most in the cast, of places, on the ground and of steps in a scene, the kinds of way from picture to picture), the writer, the second look, whether a stranger is asked before the look and how long it may take, how often a part goes back after the check and each look, the tokens of the one call, the calls in flight, the ready-made pieces that are skipped (`reel.pieces`, §6) and the sound effects (`reel.sound`: on or off, loudness, which effect each event plays; D4 is still no music). The loudness of -16 to -14 LUFS that HyperFrames asks is for a mix with a voice or music, which we do not have yet: until then the peak decides, with no limiter. Every other number, such as what a script and its page are held to, is a named constant beside the check that goes by it, which says where it comes from, and whether it is a guess; HyperFrames has them in its code too. The writers of a script are told the numbers that it is checked by. A `CUTROOM_` variable wins over the file. An unknown name, a bad value or a setting that nothing can use yet (`tries` above 1 for another step than `draw`) stops the run at its start. Keys, the key file's path and anything secret are not settings. `log.json` holds the settings of its run.
- `thinkingLimit` counts the characters of thinking as they stream in. A call past it is stopped, and the same question is asked fresh without thinking, with a note in the log; nothing of the thinking is sent back. The Claude models leave their thinking out of the stream, so there the limit does nothing, and the run says so.
- `src/llm.ts` has beside each model's price the most it writes and the thinking levels it has. A `maxTokens` above the first is refused; a level that the model runs as another one is said once, on the screen and in the log, and what is sent stays as asked. Claude Sonnet 5.6 cannot turn thinking off: "off" is its "low", said the same way, also for the call made after a limit.
- `CUTROOM_WRITER` says who writes the scenes: `scenes` (default), a call for each, or `reel`, one call for all (version B, §3). The run log records it. The one call is logged as `scene all`, so it thinks when `scene` does.
- The limit of calls in flight is per service: 4 for MiniMax (it answers 429 near 10); settable for the others.
- The run log records the model, and cost from the response where it reports one, else from the price table.
- The build session makes its real runs on MiniMax-M3 only (HANDOFF §2). Other models are built and tested with the fake server; running them for real is the owner's to start.
- The key is read from the file named by `CUTROOM_ENV_FILE` (the owner's existing `.env`). It is never printed, logged, copied or committed, and never handed to a child process.
- Any other model name, price or timing in the research record is **[R]**: verify at the source before use.

## 10. Later stages

Each is designed when it is reached; the research record has the starting material.

| stage                | starts from (research record)               |
| -------------------- | ------------------------------------------- |
| voice, words, script | §12, §13                                    |
| pictures (D10, D19: find, make, build in code; make is skipped until a model is named) | §7.8, §5.5, §20 spike 2 |
| our own checks       | §11, §23.4                                  |
| looks and templates  | §9, §4.3, HyperFrames `skills/style-sampling` |
| our own renderer     | §10                                         |
| sound                | §12.3                                       |
| service              | §15, §17 "Keep", cutroom-v2 `src/`          |

## 11. Open points

1. GSAP's licence: whether a tool that makes animated reels from a request counts as a prohibited use. Only the owner can ask its owner. Until answered, GSAP is loaded from its public CDN and no GSAP file is committed.
2. The server's cores and memory (D2), and whether it can run WebGPU pieces.
3. The system for adding templates (D14).
4. Lyria's terms for stored music tracks.
5. Hard subjects drawn in code (headphones, an ear cutaway) by a cheap model: untested; the picture check must catch a bad drawing.
6. Switching KnowScroll over waits for the owner.
