# What HyperFrames says, and what we take of it

This is the list of HyperFrames' instructions at commit `427caa5`, with a few rows from its older tag `v0.8.34`, set against this project at `73e097a`.
**TAKEN**: we carry it and nothing of ours works against it; **IN NAME ONLY**: a text of ours claims it, but no prompt or code carries it, or another line contradicts it; **STARTED** and **PLANNED**: an open issue already named it when the list was made, or a part of it is here since; **LEFT OUT**: none of these.
Worth is how much a row would do for our reels, and "now" says what happens to it: done, an issue, a row of `docs/plan.md`, not for us with the reason, or open (nothing covers it yet).
**The rule:** whoever leaves something of HyperFrames out, or takes out something we had from it, changes its row here in the same pull request, and the reason stands in the row; "the owner is told" means in the report of the work that drops it. A row that says "left out" with worth HIGH has an issue, or a decision of the owner.
A row that still says open is covered by nothing yet and is not decided.

## Counts

By verdict:

| verdict | rows | HIGH | MEDIUM | LOW | does not apply |
| - | - | - | - | - | - |
| TAKEN | 182 | 92 | 75 | 15 | 0 |
| STARTED | 10 | 6 | 4 | 0 | 0 |
| PLANNED | 6 | 1 | 4 | 1 | 0 |
| IN NAME ONLY | 15 | 6 | 7 | 2 | 0 |
| LEFT OUT | 94 | 8 | 25 | 30 | 31 |
| all | 307 | 113 | 115 | 48 | 31 |

By what happens now:

| now | rows | HIGH | MEDIUM | LOW | does not apply |
| - | - | - | - | - | - |
| done | 182 | 92 | 75 | 15 | 0 |
| #37 | 6 | 1 | 4 | 1 | 0 |
| #47 | 1 | 1 | 0 | 0 | 0 |
| #50 | 20 | 6 | 13 | 1 | 0 |
| #53 | 14 | 6 | 6 | 2 | 0 |
| #55 | 3 | 1 | 2 | 0 | 0 |
| #56 | 2 | 1 | 1 | 0 | 0 |
| later (plan) | 16 | 4 | 5 | 4 | 3 |
| not for us | 43 | 1 | 7 | 7 | 28 |
| open | 20 | 0 | 2 | 18 | 0 |
| all | 307 | 113 | 115 | 48 | 31 |

## Files

Paths are in HyperFrames' repository; a number after a name is the line. Line numbers of rows A to I were read in the skill files of CLI 0.10.79 and may differ by a little from `427caa5`.

- `SKILL` is `skills/hyperframes/SKILL.md`.
- `story`, `spec`, `look`, `film`, `storyboard`, `storyboard-format`, `motion`, `review`, `sound`, `captions`, `overlays`, `runtimes`, `format`: `skills/hyperframes/references/<name>.md`.
- `explainer`, `character`, `data`, `vertical`, `launch`, `music`, `3d`: `skills/hyperframes/references/types/<name>.md`.
- `media-use` is `skills/media-use/SKILL.md`; `media-ref`, `resolve.md`, `memory.md`, `mixing`: `skills/media-use/references/`; `sfx`, `bgm`: `skills/media-use/audio/references/`.
- `lint` is `skills/hyperframes-cli/references/lint-validate-inspect.md`; `compare-and-batch`, `unattended`, `conventions`, `beats` lie beside it.
- `registry-skill` is `skills/hyperframes-registry/SKILL.md`; `component-quality-bar` is in its `references/`.
- At `v0.8.34`: `pitch-round` is `skills/hyperframes/references/pitch-round.md`; `story-design` and `visual-design` are in `skills/faceless-explainer/references/`; `story-spine` is in `skills/hyperframes-creative/references/`; `blueprints-index`, the animation rules and `transitions/overview.md` are in `skills/hyperframes-animation/`.

Rows S are about what a film is and how it looks; rows A to I about movement, checking, review and tools. Rules that belong together share a row, so a row is not always one rule.

## SKILL.md: what kind of film, and with what

| # | HyperFrames says | where | verdict | worth | our reason | now |
| - | - | - | - | - | - | - |
| S1 | Show real things from their source; draw only what has none | SKILL:16 | IN NAME ONLY | HIGH | D10, "later" | later: plan 12 to 14 |
| S2 | Search the registry before hand-writing an effect, chart or card; our offered pieces can give little of what they are for | SKILL:16, data:15 | IN NAME ONLY | HIGH | what is offered now helps to explain (D18, the owner, 2026-12-30); no step of a script asks for a chart yet; a number that counts is written by the page | #50 |
| S3 | Read the file of the kind of film first, then story, then spec | SKILL:50,64-79 | TAKEN | HIGH | the storyline says its kind first; each kind has guides of its own (`guide/cast.md`, `guide/picture.md`); two kinds so far | done |
| S4 | Remake a video; an episode in a proven style; a film's style on a new topic | SKILL:66-68, look:21-23 | LEFT OUT | MEDIUM | D14, not designed yet | later: plan 19 |
| S5 | One file for each scene; colours and fonts as variables | SKILL:14,41, look:54-69 | TAKEN | LOW |  | done |
| S6 | Studio variables, memory, preview, app, capture, Figma, guides for the editor | SKILL:8,37-43,47-60, look:15-17 | LEFT OUT | does not apply | only what a person in the loop needs | not for us: needs an editor or a person |

## Story

| # | HyperFrames says | where | verdict | worth | our reason | now |
| - | - | - | - | - | - | - |
| S7 | One thing, in one line; what is remembered, in the viewer's words | story:9-10, explainer:3 | TAKEN | HIGH |  | done |
| S8 | One viewer doing one real task is the spine | story:11 | TAKEN | HIGH | asked for in `opens` (`guide/idea.md`) | done |
| S9 | One real piece of data travels from hook to payoff | story:11, explainer:14 | TAKEN | MEDIUM | as one of the devices | done |
| S10 | Every claim traces to a source; a number without one is left out or marked | story:12-13,87, explainer:28, data:7 | IN NAME ONLY | HIGH | a number not sure of is left out | later: plan 10 |
| S11 | Check the science and logic of each step before animating | explainer:29 | TAKEN | HIGH | a call each for logic and facts, which did not write the story; `facts` has no source to look into | done |
| S12 | Three storylines that are three different films, then one | story:17 | TAKEN | HIGH | `guide/idea.md`; two answers of two storylines each instead of one of three, so that they differ more; `pick idea` takes one, and the sketch page names the others | done |
| S13 | Five or more ideas first; keep the three that differ most; one is bold | story:17 | TAKEN | HIGH | `guide/idea.md` | done |
| S14 | A storyline says its first two seconds, beats, look and sound | story:19-23 | TAKEN | HIGH | without the sound: the reels are silent so far | done |
| S15 | Pick the one a stranger follows and remembers, before the most striking picture | story:25 | TAKEN | HIGH | `guide/pick-idea.md`, after the owner's rule that one understands why it is so | done |
| S16 | Save all three, so a later turn can switch; name the other two | story:27,30 | TAKEN | LOW | all four in `idea.json`; the sketch page names those not taken | done |
| S17 | Show the three and stop until the person picks | story:29 | LEFT OUT | does not apply | no step waits for a person | not for us: no step waits for a person |
| S18 | Devices: a moment in a day, a character does the work, one object across, before and after, and so on | story:33-43 | TAKEN | HIGH | `guide/idea.md`; without those about a product or a brand | done |
| S19 | Device: the object is the explanation | story:44, explainer:11 | TAKEN | HIGH | the one device we took, for every subject | done |
| S20 | Forms: one take, object to object, endless zoom, flight, match cuts, split screen, rebuild, cut on the beat | story:46-55 | STARTED | HIGH | in a story: object to object (`dive`, `open`, `carry`) and match cuts (`dive`, `pull-out`); one take, endless zoom, flight, split screen, rebuild and a cut on the beat are not built | #50 |
| S21 | All plain cuts means the forms were not tried | story:57 | TAKEN | HIGH | in a story at most a third of the changes are plain cuts, and code holds to it; a drawing has one picture | done |
| S22 | Before and after: the new side calm, the old side churns | story:40,57 | TAKEN | MEDIUM | as one of the devices | done |
| S23 | Frame 0 is the thumbnail, never empty | story:61, vertical:11 | TAKEN | HIGH |  | done |
| S24 | At frame 0 the line is on screen already | vertical:11 | TAKEN | MEDIUM | by the page | done |
| S25 | The first two seconds are the densest and open on a real moment, a question or the thing working | story:61, vertical:12 | TAKEN | HIGH | a moment and its question open the story, and its first step begins at once (`guide/acts.md`); that no later seconds are denser is not checked | done |
| S26 | Let the old way, or the wrong idea, fail on screen first | story:61,70 | TAKEN | MEDIUM | in `beats`: the need, or the wrong idea, which fails before his eyes | done |
| S27 | Beats with shares: hook, tension, reveal, proof, payoff, claim | story:63-75 | TAKEN | MEDIUM | in `beats`, the claim as the last: the answer to the question that was asked, and nothing after it; code works out the lengths from what happens, the biggest and the last scene stay longer | done |
| S28 | The payoff is the biggest visual moment, once, 60 to 80% in, with stillness before it | story:73, motion.md:30 | TAKEN | HIGH | in a story: once, its place checked, its main one the largest and a stillness before what it does, by code | done |
| S29 | The process runs fast, the payoff at normal speed | story:77 | TAKEN | MEDIUM | in a story the steps overlap; those of the biggest scene take 1.3 times as long (`motion.acts.slower`) | done |
| S30 | Several worlds, each with its own ground, light and scale | story:81 | TAKEN | HIGH | `places` of a story with figures, each drawn, with its ground where the feet are | done |
| S31 | Enter each world through an object; one home to return to; one carrier for the eye | story:81, launch:33 | TAKEN | HIGH | in a story: `dive`, `open` and `pull-out` go through an object, `carry` is the carrier, and the last scene is where the first was, with somebody of it (`guide/cast.md` 3 and 6) | done |
| S32 | Reading time: 0.5 s and 0.3 s a word; last line 2 s; up to 10 words | story:85, explainer:23, spec:48 | TAKEN | HIGH |  | done |
| S33 | Show, don't list: no bullets, no three cards | story:86, explainer:34 | TAKEN | MEDIUM |  | done |
| S34 | Things that repeat get an idea and a layout each | story:86 | TAKEN | MEDIUM | `happens` in `guide/cast.md`; a diagram still grows as one | done |
| S35 | Banned phrases; never "Introducing" first | story:87 | IN NAME ONLY | LOW |  | open |
| S36 | The lines alone tell it; the pictures alone tell it | story:88 | TAKEN | HIGH |  | done |
| S37 | Voice only when asked; the screen never repeats the sentence | story:89 | LEFT OUT | LOW | silent today | later: plan 7 to 9 |
| S38 | Brand mark, end card, call to action | story:93, launch:35-37 | LEFT OUT | does not apply | design §7: brand | not for us: brand |
| S39 | The accent is rationed: one word, the payoff | story:93, spec:15 | LEFT OUT | LOW | owner, run 13: a colour for each role | not for us: a colour for each role (owner, run 13) |
| S40 | A tell: every scene enters the same way | story:99 | TAKEN | HIGH | in a story each new picture has a `way`; 3 kinds at least, or all different, is asked for, and goes back only along with something else; a slide that code puts in comes from another side than those beside it | done |
| S41 | A tell: floating cards that stand in for a scene | story:100 | IN NAME ONLY | MEDIUM | none given | #53 |
| S42 | A tell: titles that move after they land | story:101 | TAKEN | MEDIUM |  | done |
| S43 | After the first render name each default it shows and ban it for this film | story:103, spec:64 | LEFT OUT | MEDIUM | none given | #53 |

## Spec

| # | HyperFrames says | where | verdict | worth | our reason | now |
| - | - | - | - | - | - | - |
| S44 | Every adjective becomes a number | spec:3-5,30-39 | TAKEN | MEDIUM |  | done |
| S45 | A look that turns the story's things into abstract shapes has failed | spec:7 | TAKEN | HIGH | objects are asked for as the thing itself (`guide/thing.md`); a story shows its cast, each drawn from its look | done |
| S46 | GOAL: what the viewer feels at the end | spec:12 | TAKEN | MEDIUM | `feels` in `guide/idea.md` | done |
| S47 | TIME and SHOTS: one line a shot, one hero move, what is read and when | spec:14,24, storyboard-format:41 | TAKEN | HIGH |  | done |
| S48 | SHOTS: how a shot hands off to the next | spec:25 | TAKEN | MEDIUM | in a story: `last` of a scene, and `first` and `way` of the next | done |
| S49 | LOOK: ground texture with its amount; the medium with numbers; light, shadow, grain | spec:15-18 | IN NAME ONLY | HIGH | against the flat ink look | #53 |
| S50 | LOOK: display face and body face, tracking | spec:16 | LEFT OUT | LOW | owner, run 17: Nunito | not for us: owner, run 17, on Nunito |
| S51 | OBJECTS drawn with the material and details that make them read without a label | spec:19-21 | TAKEN | HIGH | a description and drawings for each thing (`guide/thing.md`, `guide/draw.md`) | done |
| S52 | MOTION line: eases by role, durations | spec:22 | TAKEN | MEDIUM |  | done |
| S53 | A BANNED line for each film | spec:26 | LEFT OUT | MEDIUM | none given | #53 |
| S54 | QA: the frames to check and what each must show | spec:27 | TAKEN | MEDIUM |  | done |
| S55 | The hero fills 40% of the frame or more | spec:43 | TAKEN | HIGH |  | done |
| S56 | ... or give it a world: what is around the hero fills the frame | spec:43 | LEFT OUT | HIGH | D25 (room for words and main thing) | #37 |
| S57 | One hero move a shot, the rest holds | spec:44 | TAKEN | HIGH |  | done |
| S58 | Secondary moves go 50 to 70% as far, 0.1 to 0.2 s after | spec:44 | LEFT OUT | LOW | none given | #50 |
| S59 | Each shot causes the next | spec:45 | TAKEN | HIGH |  | done |
| S60 | An information card is complete within 2.5 s, then holds | spec:46 | LEFT OUT | LOW | no card kind | open |
| S61 | Something new every 2 to 4 s | spec:47 | TAKEN | MEDIUM |  | done |
| S62 | Text 28 px or more; cut words, never shrink | spec:48 | TAKEN | MEDIUM |  | done |
| S63a | Banned: dark void, neon, HUD, KPI cards, three cards, docked logo | spec:54,60-62 | TAKEN | MEDIUM |  | done |
| S63b | Banned: glow, bloom, particles, gradients, glass | spec:55-56 | IN NAME ONLY | LOW | the old reason, that code refuses them, is not true | open |
| S64 | Banned: cream ground, pill chips, everything centred | spec:57-58 | IN NAME ONLY | MEDIUM | our page draws all three; the owner liked run 17 | #53 |
| S65 | A look is the rules of one medium: its parts and what each may carry | spec:66-74, look:47 | STARTED | HIGH | one medium for every film, flat fills with an ink outline, in the rules of every drawing (`guide/draw-rules.md`); light itself and what is hardly wider than the outline have none (#101). The line on a medium of each film's own is out (#96): it said "no outlines" for figures too, and the drawings asked for without it were better; choosing a look is not a step of ours | #53 |
| S66 | Motion comes from the medium: ink is printed, paper cut, chalk drawn | spec:76 | LEFT OUT | HIGH | same | #53 |

## Look and presets

| # | HyperFrames says | where | verdict | worth | our reason | now |
| - | - | - | - | - | - | - |
| S67 | The same look comes out run after run; the subject's own world breaks it | look:3,47 | LEFT OUT | HIGH | D5, D13 | #53 |
| S68 | The project's design spec is normative; brand fonts | look:5-19 | LEFT OUT | does not apply | our look file plays this part | not for us: brand |
| S69 | 13 slide-deck presets, never the fallback for a film | look:25-43 | LEFT OUT | does not apply | holds by HyperFrames' own words | not for us: slide decks |
| S70 | A preset has an ornament layer, frame treatments, a self-audit, 9:16 rules | daisy-days/FRAME.md (Frame Craft Bar, Frame Treatments, Aspect-Ratio Behavior) | LEFT OUT | MEDIUM | none given | #53 |
| S71 | Avoid the default faces of generated design | look:47 | TAKEN | LOW | Nunito (owner, run 17) | done |
| S72 | No full-screen gradient on dark; atmosphere at 15 to 25% | look:51-52 | TAKEN | LOW |  | done |

## Kinds of film: explainer, character, data

| # | HyperFrames says | where | verdict | worth | our reason | now |
| - | - | - | - | - | - | - |
| S73 | Open on a person, place or situation, and the question they ask | explainer:7 | TAKEN | HIGH | `opens`, and `real`: a storyline with figures names a real place that the viewer knows, and one without is taken only when no other can be used (#104) | done |
| S74 | The device enters inside that situation; the film returns to the person with the answer | explainer:7 | TAKEN | HIGH | asked for, and checked: the first and the last scene are in `real`, and somebody of the first is in the last; that the device does not open the film alone is only asked for | done |
| S75 | One diagram that grows, a part a beat | explainer:12 | TAKEN | HIGH | the only device, for every subject | done |
| S76 | The camera tours the object: cutaway, exploded view, dive in | explainer:11, data:14, 3d:14 | STARTED | HIGH | in a story: `push` from one to the next, and `dive` into one; a cutaway and an exploded view are not built | #50 |
| S77 | Each step morphs out of the last | explainer:13, launch:28 | IN NAME ONLY | MEDIUM | none given | #50 |
| S78 | Shapes of information (number, myth, before and after, ...): pick the shape, then the picture | explainer:16-18 | TAKEN | HIGH | `shape` in `guide/idea.md`; not the quote and the chapter card, which show words only | done |
| S79 | Labels on the part, appearing with it; no legend | explainer:24, data:11 | TAKEN | HIGH |  | done |
| S80 | End on the one idea in one line; no brand card | explainer:30 | TAKEN | HIGH |  | done |
| S81 | Tells: whole diagram at once, icons in circles | explainer:34 | TAKEN | MEDIUM |  | done |
| S82 | A character carries the film, gives each cut its cause and the jokes | character:3, story:36 | STARTED | HIGH | figures carry the story and the ways from picture to picture; jokes are not asked for | #47 |
| S83 | Acting: anticipation, squash, new face, settle; hold the reaction | character:7,8,14 | TAKEN | HIGH | a figure in a story: wind-up, squash, new face, settle (`motion.acting`), and by code nothing else begins until it has landed | done |
| S84 | Idle breath and blink are life in a character | character:8 | TAKEN | HIGH | by the page for a cast that acts or has eyes, no two in step; not in a diagram | done |
| S85 | Parts are offset, head leads; feet on the ground, eyes on what they look at | character:9-10 | TAKEN | MEDIUM | see H3 and H4 | done |
| S86 | A rig is parameters over time; moods as keyed states | character:18 | TAKEN | MEDIUM | each mood has its own eyes, brows, cheeks, mouth and arm angles in one drawing (`guide/draw-moods.md`); `become` goes from one to the other | done |
| S87 | Outlines redrawn 12 times a second | character:19 | LEFT OUT | MEDIUM | none given | #53 |
| S88 | A number is earned by a scene, made physical, biggest on screen; counts up, then holds | data:5-6, film:45, story:42 | TAKEN | HIGH | in a story, one of the cast: the page writes it, as wide as the free part, and it counts up to what a fact says, then stays (`src/count.ts`, after `count-up`); that a scene earns it is asked for; a drawing has none | done |
| S89 | Charts in reading order: axis, reference line, data, one note | data:11 | LEFT OUT | HIGH | "for later" | #55 |
| S90 | One series coloured, the rest grey | data:12 | LEFT OUT | LOW | owner, run 13 | not for us: a colour for each role (owner, run 13) |
| S91 | The same object carries on into the next scene | data:13 | TAKEN | MEDIUM | in part: it stays, cannot change into another | done |
| S92 | One source of figures; rounded alike; a small source line on screen | data:7, explainer:28 | LEFT OUT | MEDIUM | none given | #55 |

## Vertical

| # | HyperFrames says | where | verdict | worth | our reason | now |
| - | - | - | - | - | - | - |
| S93 | Words and subject inside y 288-1248, x 120-888 | vertical:7 | TAKEN | HIGH | D25 | done |
| S94 | The question arrives in the first beat; the picture hooks without sound | vertical:12-13 | TAKEN | HIGH | the first scene says no fact, it asks (checked) | done |
| S95 | One subject, centred, stacked; side by side rebuilt as a sequence | vertical:17 | LEFT OUT | MEDIUM | figures stand on one ground, beside or behind each other, as large as the width allows; a diagram compares side by side (run 17) | not for us |
| S96 | Titles 4 to 9% of the height, about 5 words a line | vertical:18, motion.md:29 | IN NAME ONLY | HIGH | the old reason does not hold: most lines come out at 2.9% | #53 |
| S97 | Shots of 1 to 2 s; the payoff before the swipe | vertical:23 | LEFT OUT | LOW | owner: reels are too fast | not for us: owner found the reels too fast |
| S98 | Outside the safe area only decoration, but it is filled | vertical:7 | IN NAME ONLY | MEDIUM | our prompt asks for few quiet shapes | #37 |
| S99 | Talking heads, captions for speech | vertical:13,19 | LEFT OUT | does not apply | no presenter, no voice | not for us: no presenter or voice |

## Film, launch, music, 3D, storyboard

| # | HyperFrames says | where | verdict | worth | our reason | now |
| - | - | - | - | - | - | - |
| S100 | A thing is revealed when named; nothing frozen after the first quarter | film:9 | TAKEN | MEDIUM |  | done |
| S101 | Words a scene for a voice; trim the script, never stretch the motion | film:7-8 | LEFT OUT | LOW | comes with the voice | later: plan 8 |
| S102 | Up to six scenes in one context | film:10 | TAKEN | LOW | version B | done |
| S103 | From a website, from a pull request | film:12-28 | LEFT OUT | does not apply |  | not for us: we start from a topic, not a site or code |
| S104 | A real place on real imagery; camera from globe to street; credit line | film:37-41 | LEFT OUT | HIGH | none given, though D10 asks for it | #56 |
| S105 | Kinetic type, 3 to 7 words | film:45, story:41 | TAKEN | LOW | one text effect for a reel, or none (the owner, 2027-01-02), out of 14. The other 33 cannot be made by plain calls on the words of the page: they draw on a canvas (`particle-text-dissolve`, `colorama-wipe`, `wordmark-tiles`); change the letters or the words (`split-flap-board`, `caret-swap`, `kinetic-type-swap`, `line-swap`, `matrix-decode`, `morph-text`, `scramble-reveal`, `slot-machine-roll`, `strikethrough-replace`, `ticker-takeover`) or their type (`weight-wave`, `variable-axis-type`, `tracking-in`); need a mask, a blend or copies of the text (`shimmer-sweep`, `scan-band`, `rgb-glitch-text`, `caption-blend-difference`, `yt-prism-title`, `mk-emphasis-type`) or a second text (`vox-annotate`, `titlecard-calm`, `titlecard-lockup`, `logo-brand-close`); have to measure where words or letters lie (`kinetic-center-build`, `line-by-line-slide`, `hw-path-text`, `char-slam-explode`); turn in 3D (`perspective-marquee`); or end without the words at rest (`blur-out-up`, `extended-keyframe`) | done |
| S106 | Draw a line without a dot at its end | film:47 | TAKEN | LOW |  | done |
| S107 | Find a point in an image (`locate.mjs`) | film:48 | LEFT OUT | does not apply | no images yet | not for us: no images yet |
| S108 | Real product UI, cursor, end card | launch:5-13,23-29,37 | LEFT OUT | does not apply | design §7: product advice | not for us: product and brand |
| S109 | What is shared is real people and real results | launch:3 | LEFT OUT | MEDIUM | none given | open |
| S110 | Establish the whole, isolate the part, return it with its result | launch:17-21 | TAKEN | MEDIUM | in `beats` | done |
| S111 | Song structure, lyrics | music:5-16 | LEFT OUT | does not apply | no track | not for us: no track |
| S112 | A physical medium carries a film further than effects | music:20 | LEFT OUT | HIGH | none given; counted with S65 | #53 |
| S113 | 3D: simulate once, one hero, light with numbers | 3d:5-21 | LEFT OUT | does not apply | D1 | not for us: no 3D now (D1) |
| S114 | Stills of each shot before anything is animated | storyboard:9-12 | TAKEN | HIGH | as sketches, and with the real drawings (`script --draw`) | done |
| S115 | The board page, notes on frames, approval | storyboard:13-36 | LEFT OUT | does not apply | needs a person | not for us: needs a person |
| S116 | Plan fields `message`, `arc`, `audience` | storyboard-format:15-17 | TAKEN | MEDIUM | as `claim`, `shape` and `beats`; the audience is always somebody who knows nothing about it | done |
| S117 | Plan fields `reads`, `duration`, a line a frame | storyboard-format:24-41 | TAKEN | HIGH |  | done |

## Media

| # | HyperFrames says | where | verdict | worth | our reason | now |
| - | - | - | - | - | - | - |
| S118 | Images and icons by search | media-use:26, media-ref resolve.md:17-18 | LEFT OUT | HIGH | D10: no HeyGen catalogue; free sources planned | later: plan 12 to 14 |
| S119 | Logos from their free sources, never redrawn | media-use:27, resolve.md:19 | LEFT OUT | LOW | D10 says the same | later: plan 12 |
| S120 | Look at the candidates first; reuse before making | media-use:18 | LEFT OUT | MEDIUM | the library is only designed | later: plan 13 to 14 |
| S121 | Treatments, grades, cutouts, reframing of footage | media-use:31-32,42-44, media-ref grading, media-treatments, operations | LEFT OUT | does not apply | no photographs yet | not for us: no photographs yet |
| S122 | A printed or duotone treatment ties found pictures to the look | media-use:44, media-ref media-treatments | LEFT OUT | MEDIUM | not written down for the picture step | #56 |
| S123 | Paid generation, avatars, credits, sign-in, preferences | media-use:34-48, media-ref memory, heygen, setup | LEFT OUT | does not apply | design §7 | not for us: paid, or needs a person |
| S124 | Freeze an approved film as a recipe: look and storyboard with blanks | media-ref memory.md:19-27 | LEFT OUT | MEDIUM | none given | later: plan 19 |

## The older HyperFrames: story and design

| # | HyperFrames says | where | verdict | worth | our reason | now |
| - | - | - | - | - | - | - |
| S125 | Two passes: story, then picture, which may not change it | story-design, visual-design | TAKEN | HIGH |  | done |
| S126 | The gate without a person: what subject, feeling and surface look like; five concepts, some improbable | pitch-round:11-24,34-36 | TAKEN | HIGH | `guide/idea.md`; not the question on the surface, which is always a phone, nor the check of silhouettes | done |
| S127 | Four structures (concept, how-to, list, story): choose one | story-design:61-74 | TAKEN | HIGH | as `shape`; not the list of equal items, which explains nothing | done |
| S128 | Nine kinds of hook; no generic definition to open | story-design:112-128 | TAKEN | HIGH | no definition opens; of the nine kinds one, a situation with its question: there is no voice for the others | done |
| S129 | Clarity techniques and a feeling for each beat | story-design:130-154 | TAKEN | MEDIUM | comparison, belief against reality, the return to the beginning, in devices, shapes and beats; one feeling for the film, none for each beat | done |
| S130 | Value by the second beat; delete-the-evidence test | story-spine:11-18 | LEFT OUT | MEDIUM | the claim comes last, as in story:73-75; its test, whether the pictures alone prove it, is in `guide/logic.md` | not for us |
| S131 | Props come from the subject: if one could stand in another video, swap it | story-spine:39-43 | TAKEN | HIGH | `look` in `guide/idea.md` | done |
| S132 | Three framings or more; three depth layers; stack in portrait | visual-design:84-99 | STARTED | MEDIUM | a row behind, a row in front and the place; the biggest one nearer, and near ones by `push`; stacking: S95 | #50 |
| S133 | One look and movement text for the whole film, written once | visual-design:101-110 | TAKEN | MEDIUM |  | done |
| S134 | 22 shot shapes with times (camera journey, comparison, count-up, ...) | blueprints-index:7-96 | STARTED | HIGH | none fits a diagram; in a story three are told in `guide/acts.md`: near to whole, a tour, a deed and its effect (zoom-out-workspace-reveal, spatial-pan-stations, camera-journey); counted with S20 | #50 |
| S135 | 48 movement recipes | hyperframes-animation/rules/ | TAKEN | MEDIUM | three taken; see I4 | done |
| S136 | Enrich the request; house style, named styles, palettes | hyperframes-creative | LEFT OUT | LOW | dropped by HyperFrames itself | not for us: HyperFrames dropped it (D13) |

## A. Movement

| # | HyperFrames says | where | verdict | worth | our reason | now |
| - | - | - | - | - | - | - |
| A1 | A fast move carries blur on its own ease | motion:7 | LEFT OUT | MEDIUM | "not possible in our page" is false; only a prompt forbids it | #50 |
| A2 | One move is one tween | motion:7 | TAKEN | MEDIUM |  | done |
| A3 | Real motion blur at render | motion:8 | LEFT OUT | MEDIUM | none; would need sub-frames | #50 |
| A4 | Arrive slowly, leave quickly and cleanly | motion:9 | TAKEN | MEDIUM |  | done |
| A5 | Ease by role; one ease on everything is the flat default | motion:10 | PLANNED | MEDIUM |  | #37 |
| A6 | Springs by damping; size and place may bounce | motion:11 | TAKEN | MEDIUM | figures overshoot and settle (`motion.acting`); a diagram does not | done |
| A7 | Exits 40-50% shorter than entrances | motion:12 | TAKEN | LOW |  | done |
| A8 | The next thing starts when the one before is 30-50% done | motion:12 | TAKEN | HIGH | in a story, 0.4 (`motion.acts.begins`), but what answers a step waits until it is over; in a drawing one step after the other | done |
| A9 | Stagger: letters one frame, words 60-120 ms, items 40-80 ms | motion:12 | STARTED | MEDIUM | words come 67 to 80 ms apart (`motion.words`); things that arrive 0.3 s (#37), for each of them is to be seen; no single letters | #50 |
| A10 | Beat grid: cut on the beat | motion:13 | LEFT OUT | LOW | no music yet | later: plan 22 |
| A11 | Hold 0.3-0.75 s before the payoff, played at normal speed | motion:30 | TAKEN | MEDIUM | in a story, 0.5 s before the main one of the biggest scene does something (`motion.acts.still`) | done |
| A12 | Contrast speeds; movement inside short shots | motion:30, vertical:23 | LEFT OUT | MEDIUM | owner: too fast; holds for length only | #50 |
| A13 | Movement may go on: the thing working, a character acting | motion:31 | TAKEN | MEDIUM |  | done |
| A14 | No pulse, float, drift or late slow push | motion:32 | TAKEN | MEDIUM |  | done |
| A15 | Not every scene enters the same way | motion:32 | TAKEN | HIGH | same as S40 | done |
| A16 | Second movements travel 50-70% as far, 100-200 ms later | spec:44 | LEFT OUT | MEDIUM | clarity; does not hold for followers | #50 |
| A17 | One main movement a shot | spec:44 | TAKEN | HIGH |  | done |
| A18 | Something new every 2-4 s | spec:47 | TAKEN | MEDIUM | measured on the script only (D8) | done |
| A19 | Remove about a third of the movement on the second pass | review:40 | TAKEN | LOW |  | done |
| A20 | "Too fast": slow zooms and pans to 0.7 | motion:54 | TAKEN | MEDIUM | taken as a limit | done |
| A21 | "Speed this up", "the titles move" | motion:55-56 | LEFT OUT | does not apply | needs a person | not for us: needs a person |
| A22 | "Feels like slides": enter through an object, cut in mid-move | motion:57 | TAKEN | HIGH | same as S31; `dive` and `pull-out` change at the fastest frame | done |
| A23 | One diagram that grows, a part a beat | explainer:12 | TAKEN | HIGH |  | done |
| A24 | Each step morphs out of the last | explainer:13 | IN NAME ONLY | MEDIUM | none | #50 |
| A25 | Count up 1.2-1.6 s, then hold; the number is the biggest thing | data:6, film:45 | TAKEN | HIGH | in a story: 1.4 s (`motion.count` in the look file), then it holds; a figure beside it may be higher; a drawing has none, since #45 | done |
| A26 | Chart built in reading order, one series lit | data:11-12 | LEFT OUT | MEDIUM | none | #55 |
| A27 | The same object carries across beats | data:13 | TAKEN | HIGH |  | done |

## B. Titles, cuts and transitions, camera

| # | HyperFrames says | where | verdict | worth | our reason | now |
| - | - | - | - | - | - | - |
| B1 | A landed title is dead still | motion:20 | TAKEN | MEDIUM |  | done |
| B2 | Vary the entrance within a film | motion:20 | STARTED | HIGH | four take turns in a reel with places; any other keeps the drop | #50 |
| B3 | Four usable entrances (blur a word, grey to ink, line blurs in, letters) | motion:21-24 | TAKEN | HIGH | by the page (`motion.words`): each word wiped open in place of its letters | done |
| B4 | One word rolls through options | motion:27 | LEFT OUT | LOW | none | open |
| B5 | Title behind the subject, with a matte of the person | motion:26 | LEFT OUT | does not apply | no footage | not for us: no footage |
| B6 | Hold 0.5 s + 0.3 s a word, last line 2 s | motion:28 | TAKEN | HIGH |  | done |
| B7 | Words leave in 0.13-0.25 s, blurred or with the scene's move | motion:28 | TAKEN | MEDIUM | in 0.15 s, or with a slide; where the picture goes on they are swapped (B20) | done |
| B8 | Title 4-9% of the height, one word in the accent | motion:29 | TAKEN | MEDIUM | the writer of the words may set one word of a line between stars, a drawing has it as `strong`; the page gives it its colour | done |
| B9 | Hero words fill 60-90% of the width | motion:29 | LEFT OUT | LOW | none | #53 |
| B10 | 3-5 kinds of transition, each caused by something on screen | motion:36 | TAKEN | HIGH | in a story: 3 to 5 of six kinds (`reel.story.ways`) are asked for, as in S40; each is out of or into something that is seen | done |
| B11 | At most a third of the seams are hard cuts | motion:36 | TAKEN | HIGH | in a story: a third; code turns what is over it into another way | done |
| B12 | Zoom through an object into the next picture | motion:40 | TAKEN | HIGH | in a story: `dive` | done |
| B13 | Object grows and becomes the world | motion:41 | TAKEN | HIGH | in a story: `open`, a circle out of the thing | done |
| B14 | Morph: one container widens into the next | motion:42 | LEFT OUT | MEDIUM | needs two drawings with one outline, and each is drawn alone; carrying a thing across (B15) does its work | not for us: drawn alone |
| B15 | Carry across: the result lands in the next picture | motion:43 | TAKEN | HIGH | in a story: `carry` | done |
| B16 | Colour flood: the hero stays, the ground changes | motion:44 | TAKEN | MEDIUM | in a story: the step `light` gives the whole place another colour in 0.4 s behind who stands there; four colours in the look file | done |
| B17 | Whip | motion:45 | LEFT OUT | MEDIUM | the owner found the reels too fast; a `slide` of 0.25 s is one, by a number of the look file | not for us: too fast |
| B18 | Iris from a point | motion:46 | TAKEN | MEDIUM | in a story: `open` | done |
| B19 | Dip cut: darker for 3 frames before a cut | motion:47 | LEFT OUT | LOW | none | open |
| B20 | Blur swap: words swap, the ground never cuts | motion:48 | TAKEN | MEDIUM | the box stays, in a reel with places | done |
| B21 | Cut at the fastest frame, same speed on both sides | motion:14 | TAKEN | MEDIUM | in a story: `dive` and `pull-out` | done |
| B22 | Softer hard cut between footage shots | motion:15-19 | LEFT OUT | does not apply | no footage | not for us: no footage |
| B23 | Speeds match across a seam | motion:100 | LEFT OUT | LOW | lost with B21 | open |
| B24 | States before and after a cut agree | motion:98 | TAKEN | HIGH |  | done |
| B25 | Punch-in, zoom, pan on a wrapper | motion:63 | TAKEN | HIGH | `push`, `pull` and `shake`, asked for in a story (`guide/acts.md`) | done |
| B26 | The camera tours the object | explainer:11 | TAKEN | HIGH | in a story: `push` from one to the next | done |
| B27 | The camera dives into the one value that matters | data:14 | TAKEN | MEDIUM | in a story a `dive` goes into a number as into any other thing | done |
| B28 | Crop or mask reveal | motion:64 | STARTED | MEDIUM | of words; of things code accepts it and no prompt says it | #50 |
| B29 | Speed changes and freezes of footage | motion:65-67 | LEFT OUT | does not apply | no footage | not for us: no footage |
| B30 | Ready transitions and camera moves in the registry | motion:50,69 | LEFT OUT | HIGH | ours in their place, after the same rules (`src/ways.ts`, `src/camera.ts`); the owner, 2026-12-30 (D18) | not for us: ours in their place |

## C. Review

| # | HyperFrames says | where | verdict | worth | our reason | now |
| - | - | - | - | - | - | - |
| C1 | Look as a harsh director, not the author | review:3 | TAKEN | MEDIUM | wording in #37 | done |
| C2 | Sheet: each scene just after its start, and its middle | review:11 | TAKEN | HIGH | start + 0.3 s small; the middle is our still at 60%, large | done |
| C3 | Sheet: a strip across every cut | review:11 | TAKEN | HIGH | the two sides of each change to another picture, not five stills of every cut, for tokens: how a change moves is code (#58), the same each time | done |
| C4 | Sheet: phone width, 360 px | review:11,30 | TAKEN | MEDIUM | stills of start, cut and main step are 360 px; the two of the hold stay 540 | done |
| C5 | 8 frames through the main movement and payoff | review:12, motion:77 | TAKEN | HIGH | three through the main step, not 8: the issue's number, for tokens | done |
| C6 | A stranger names every object first | review:18 | TAKEN | HIGH | asked before the look (`guide/stranger.md`), its answer set beside the sentence | done |
| C7 | Read the beats in order as a story | review:18 | TAKEN | HIGH |  | done |
| C8 | Reads as what it is, separates from ground, framing and contact | review:24-26 | TAKEN | HIGH |  | done |
| C9 | Timing as a first-time viewer: pops, jumps, one curve | review:27 | TAKEN | HIGH | `src/movement.ts` finds what jumps, comes or goes at once, in a scene and at a cut; all movements on one curve are noted in the log; the look sees both sides of a change of picture | done |
| C10 | Which tells are on screen | review:28 | LEFT OUT | MEDIUM | the look and the eases are fixed by the look file; about 700 calls of movement in 17 saved runs held one loop and one bounce | not for us: hardly any to find |
| C11 | With the words covered, is the story still told? | review:29 | TAKEN | HIGH |  | done |
| C12 | Numbers over your eye | review:14 | TAKEN | LOW |  | done |
| C13 | A note: time, where, problem, exact change, what stays | review:34 | PLANNED | MEDIUM |  | #37 |
| C14 | Rank P0, P1, P2 | review:36-38 | PLANNED | MEDIUM |  | #37 |
| C15 | Never a score | review:40 | TAKEN | LOW |  | done |
| C16 | Second pass only on what changed | review:40 | TAKEN | MEDIUM |  | done |
| C17 | When a fix does not hold, list every difference | review:40 | PLANNED | LOW |  | #37 |
| C18 | Fresh eyes, not the maker | review:42 | TAKEN | MEDIUM |  | done |
| C19 | Keep a version to go back to | review:42 | TAKEN | MEDIUM | each round of fixes keeps the best version of each scene and of the drawings, not of the whole page; `kept` in `log.json` says which, and why not the last | done |
| C20 | Small edit: look at just the change | review:5 | TAKEN | LOW |  | done |
| C21 | Delivery note: measured, not measured, weakest shot | review:46-51 | LEFT OUT | LOW | none | open |
| C22 | Measure the sound of the finished file | review:57-59 | LEFT OUT | LOW | the mix is measured to set its level; the finished file is not read for sound | open |
| C23 | Desktop handoff | review:61-64 | LEFT OUT | does not apply | product feature | not for us: HyperFrames product feature |
| C24 | Path of one object drawn over time | motion:75-76 | TAKEN | MEDIUM | in the sketch of the script, a dot for every tenth of a second | done |
| C25 | Side by side with a reference video | motion:78 | LEFT OUT | does not apply | no reference | not for us: no reference video |
| C26 | Close-up at full size for thin edges | lint:143 | LEFT OUT | MEDIUM | it is for thin edges, glass and particles; our thinnest line is 4 px, and stills at full size would add about 25,000 tokens (estimate) to the 12,000 of a look | not for us: no edge that thin |

## D. Check and lint

| # | HyperFrames says | where | verdict | worth | our reason | now |
| - | - | - | - | - | - | - |
| D1 | Runtime errors, failed requests | lint:46 | TAKEN | HIGH |  | done |
| D2 | Text outside its box or frame, clipped, covered | lint:47 | TAKEN | HIGH |  | done |
| D3 | An opaque element covers the canvas | lint:47 | TAKEN | MEDIUM | from code, not pixels | done |
| D4 | Text outside the safe zone | lint:47 | TAKEN | MEDIUM | wider than theirs | done |
| D5 | Contrast at 5 moments | lint:49 | TAKEN | MEDIUM |  | done |
| D6 | A contrast finding names a colour that passes | lint:49,90 | LEFT OUT | LOW | none; our colours are roles | open |
| D7 | A line not read in time | lint:51 | TAKEN | HIGH |  | done |
| D8 | 3 s with nothing changing, on the page | lint:52 | TAKEN | HIGH | measured on pictures of the page, and in the file | done |
| D9 | The timeline does not move | lint:69 | TAKEN | HIGH | asked of each scene, on its pictures; `#pulse` is gone | done |
| D10 | Text below the floor | lint:53 | TAKEN | MEDIUM | by fixed sizes | done |
| D11 | First frame empty | lint:54 | TAKEN | MEDIUM |  | done |
| D12 | Over 15 s and no sound | lint:55 | TAKEN | HIGH | effects are on by default, so no rule asks for them | done |
| D13 | Blank span | lint:56 | TAKEN | LOW | on the script | done |
| D14 | Audio file checks | lint:57-65 | LEFT OUT | LOW | the settings are refused when the file of a sound is not there; nothing else of a file is checked | open |
| D15 | Movement asserted on the page | lint:92-118 | TAKEN | MEDIUM | the script is what they have an author write down: `src/movement.ts` asks the page for what each step shows, and `movesFindings` holds the calls to their numbers | done |
| D16 | Measure at every start and end of a movement | lint:37 | TAKEN | MEDIUM | what a step shows is looked for as it ends (`leave`: as it begins), the ends of lines midway too; texts and boxes are not measured there: on seven saved pages that found nothing new for up to 0.5 s more, and theirs is off unless asked for | done |
| D17 | Findings that last are errors, passing ones notes | lint:69 | TAKEN | MEDIUM |  | done |
| D18 | A line that lost its end | lint:69 | TAKEN | MEDIUM | the script says which line leads to which thing, and the page is measured with their 32 px; theirs guesses by names and nearness, and was wrong on 17 axes of runs 15 and 17 | done |
| D19 | Turning points that drift | installed CLI | TAKEN | MEDIUM | for parts that have a joint: `src/picture.ts` finds a turn around another point in the code, and `src/movement.ts` measures it on the page | done |
| D20 | Crops of each finding for the fixer | lint:149-161 | TAKEN | MEDIUM | for a scene's writer whose model reads pictures, also for the warnings that go back; who mends a drawing gets the words only | done |
| D21 | Look at the pictures before tuning warnings | lint:11 | TAKEN | LOW |  | done |
| D22 | Opt-out marks for wanted overlap | lint:71-77 | TAKEN | LOW |  | done |
| D23 | Marks for a wanted hold or blank | lint:78-79 | LEFT OUT | LOW | needed only with D8 | open |
| D24 | Caption zone and frame checks | lint:81-88 | LEFT OUT | does not apply | words have one fixed place | not for us: words have one fixed place |
| D25 | Lint before the browser | lint:9 | TAKEN | MEDIUM |  | done |
| D26 | Lint: all GSAP errors |  | TAKEN | MEDIUM | one newer code missing, LOW | done |
| D27 | A check is not a visual gate | component-quality-bar:32-34 | TAKEN | MEDIUM | the look step follows | done |

## E. Sound

| # | HyperFrames says | where | verdict | worth | our reason | now |
| - | - | - | - | - | - | - |
| E1 | Over 15 s, music and sounds on visible actions | sound:7 | PLANNED | HIGH | effects by rule are in (#52); music is not (D4) | later: plan 22 |
| E2 | Whoosh on a cut or a large fast card | sound:31 | TAKEN | HIGH | on another picture: a `way` in, or more of what is seen changes than stays; no sound for a large fast move | done |
| E3 | Pop when a thing lands | sound:33 | TAKEN | HIGH | on whatever appears or is copied, which is wider than a badge, chip or number; at most one moment in `gap` seconds | done |
| E4 | Soft tick for text line by line | sound:32 | LEFT OUT | LOW | our words come one by one in under half a second, and a tick for each would be too much; it is for things that come one after another | open |
| E5 | Riser into impact once, on the payoff | sound:34 | TAKEN | HIGH | in a story on what the main one of its biggest scene does, in a drawing on the first step of the scene that says the answer | done |
| E6 | Click on a real cursor click | sound:30 | LEFT OUT | does not apply | no cursor | not for us: no cursor |
| E7 | Few and exact, each with a cause on screen | sound:26 | TAKEN | MEDIUM | draw, move, turn, travel, leave and point-out are silent | done |
| E8 | The first strong hit lands one frame after the picture | sound:36 | TAKEN | MEDIUM | `after`, one frame; each take says where its hit is | done |
| E9 | Rotate two or three takes | sound:39 | TAKEN | MEDIUM | three pops and two whooshes in turn; one riser, impact and tick | done |
| E10 | Levels: hits over the bed, peak and loudness | sound:37,44 | PLANNED | MEDIUM | the peak is held at -1 dBTP; -16 to -14 LUFS is for a mix with a voice or music, so until then the peak decides, with no limiter | later: plan 22 |
| E11 | Effects found without a key; files bundled (theirs are Pixabay licence; take CC0) | sfx:3-6 | TAKEN | HIGH | made by our own FFmpeg commands (THIRD_PARTY.md): the CC0 sites tried refused automated fetches | done |
| E12 | Music by feel and tempo | sound:20, bgm | LEFT OUT | MEDIUM | D4, after the voice | later: plan 22 |
| E13 | No music source: deliver silent and say so | sound:22 | LEFT OUT | LOW | none | open |
| E14 | The voice is the clock | sound:14 | LEFT OUT | does not apply | D20, voice later | later: plan 8 |
| E15 | The music is the clock; sound acts the story | sound:15-16 | LEFT OUT | LOW | until music | open |
| E16 | Each story says its sound in one line | sound:9; storyboard-format:42 | LEFT OUT | LOW | the table gives the sounds by rule; a story says nothing of them | open |
| E17 | No synthesised tones, chimes or dings | sound:41 | LEFT OUT | LOW | our pop and impact have a short falling sine in them | open |

## F. Captions, overlays, other runtimes, page rules

| # | HyperFrames says | where | verdict | worth | our reason | now |
| - | - | - | - | - | - | - |
| F1 | Captions from a transcript, word by word | captions | LEFT OUT | does not apply | no voice yet (D20) | later: plan 9 |
| F2 | Overlays on a talking head | overlays | LEFT OUT | does not apply | design §7; no footage | not for us: no footage |
| F3 | One text group at a time, fitted, in the safe area | captions | TAKEN | MEDIUM |  | done |
| F4 | Finite repeats, no clock, no random | runtimes:7-14 | TAKEN | HIGH |  | done |
| F5 | Lottie, Three.js, canvas, p5, anime.js | runtimes:19-31 | LEFT OUT | LOW | plain calls only; D18 for 3D | not for us: plain calls only for a cheap model |
| F6 | Timeline registered after fonts, seekable | runtimes, motion:96 | TAKEN | HIGH |  | done |
| F7 | Clips half open in time; dash trick for round caps | format | TAKEN | MEDIUM |  | done |
| F8 | Clips on different tracks may overlap, for a crossfade | format; storyboard-format:31 | TAKEN | HIGH | both pictures are on the page while a `way` lasts | done |
| F9 | Studio lanes, variables, keyframe handles | format, motion:102 | LEFT OUT | does not apply | needs a person | not for us: needs a person |
| F10 | One paused timeline, ids, sizes | SKILL:22-33 | TAKEN | HIGH |  | done |
| F11 | A `transition_in` for each scene in the plan | storyboard-format:31 | TAKEN | HIGH | in a story: `way` | done |

## G. Tools and registry

| # | HyperFrames says | where | verdict | worth | our reason | now |
| - | - | - | - | - | - | - |
| G1 | Take the largest unit that fits, then edit it | registry-skill:53 | IN NAME ONLY | HIGH | only what helps to explain is offered (D18); no step of a script asks for a chart yet; a number that counts is written by the page | #50 |
| G2 | Search by what the beat should do | registry-skill:19 | IN NAME ONLY | MEDIUM | none | #50 |
| G3 | Search the registry before hand-writing an effect | registry-skill:12 | IN NAME ONLY | MEDIUM | none | #50 |
| G4 | Snapshot a piece at four moments before trusting it | component-quality-bar:49-50 | LEFT OUT | LOW | none | open |
| G5 | Contributor rules, publishing pieces | registry | LEFT OUT | does not apply | we publish none | not for us: we publish no pieces |
| G6 | Compare two versions side by side | compare-and-batch:11-34 | TAKEN | MEDIUM | two tries of a drawing (`pick drawings`) and of a scene (`pick scenes`), and both beside their repairs: the same moments of each, as it asks for, "verifying that a repair preserves the intended look"; two versions of a storyline, of the story made of it and of its steps, read as a stranger would see them (`guide/pick-idea.md`, `guide/pick-story.md`, after review:18 and :29) | done |
| G7 | Batch, variables, grades | compare-and-batch | LEFT OUT | does not apply | one reel a run | not for us: one reel a run |
| G8 | Probe the finished file | unattended:20-22 | TAKEN | MEDIUM |  | done |
| G9 | Look for black and frozen stretches in the file (our own promise) | not HyperFrames' | TAKEN | MEDIUM | empty stretches (black included) and frozen ones, said and logged | done |
| G10 | Beats of a track | beats | LEFT OUT | does not apply | no music | later: plan 22 |
| G11 | Pin the version | conventions | TAKEN | MEDIUM | own code, copied from v0.8.34 | done |
| G12 | Never render before the person approves | conventions:17 | LEFT OUT | does not apply | no person | not for us: no step waits for a person |
| G13 | Preview, publish, cloud, doctor, telemetry, feedback, init | hyperframes-cli references | LEFT OUT | does not apply | services or a person | not for us: HyperFrames services or a person |
| G14 | List each still's visible elements with boxes | lint:139 | LEFT OUT | LOW | none | open |
| G15 | Ready caption styles | registry, tags `captions`, `caption-style` | LEFT OUT | MEDIUM | ours in their place, after motion.md; the owner, 2026-12-30 (D18) | not for us: ours in their place |
| G16 | Ready backgrounds and textures | registry, tags `background`, `ambient`, `texture` and the like | LEFT OUT | LOW | drawn for each story; the owner, 2026-12-30 (D18) | not for us: ours in their place |
| G17 | Ready overlays (lower thirds, social media cards) and screens (browser, phone, chat, terminal) | registry, tags `overlay`, `device`, `browser`, `chat` and the like | LEFT OUT | MEDIUM | nothing in their place; the owner was told, 2026-12-30 (D18) | open |

## H. Characters in motion

| # | HyperFrames says | where | verdict | worth | our reason | now |
| - | - | - | - | - | - | - |
| H1 | A mood changes through a take | character:7 | TAKEN | HIGH | `become` is the page's: a squash, the lids shut, the other face under them, a settle (`src/acting.ts`) | done |
| H2 | Squash, stretch, overshoot, follow-through | character:8 | TAKEN | HIGH | in every deed of the look file, with the numbers of `mascot-rig`; how a mouth chews and how a hand reaches a thing are ours, for HyperFrames has neither | done |
| H3 | Never all parts at once by one amount; head leads | character:9 | TAKEN | HIGH | by code: eyes and head first, then one arm after the other; no two of a cast breathe or blink in step | done |
| H4 | Feet on the ground, hands on props, eyes on the thing | character:10 | TAKEN | MEDIUM | code puts feet on the ground, tells the drawing of the place where that begins, and puts held things into hands; what is held goes with the hand; `reach` and `look` turn the eyes to the side where the thing is, not up or down | done |
| H5 | Play the action fast, then hold the reaction | character:14 | TAKEN | MEDIUM | by code: a deed 0.7 s, then 0.6 s in which nothing else begins (`motion.acts`) | done |
| H6 | A rig: arm, eye and mouth states as keyed values | character:18 | TAKEN | HIGH | a drawing has the eye and mouth states of all moods and an angle for each arm; brows and cheeks are drawn with the eyes, not turned by numbers; `become`, `act.pose` and `act.reach` are the keys over time | done |
| H7 | Line boil | character:19 | LEFT OUT | LOW | steady ink is our look | #53 |

## I. The older HyperFrames: movement

| # | HyperFrames says | where | verdict | worth | our reason | now |
| - | - | - | - | - | - | - |
| I1 | Two passes: story, then picture on a fixed story | story-design, visual-design (v0.8.34) | TAKEN | HIGH |  | done |
| I2 | Time windows in seconds inside a scene | visual-design (v0.8.34) | TAKEN | HIGH |  | done |
| I3 | Every element gets a verb with a recipe | visual-design (v0.8.34) | TAKEN | HIGH |  | done |
| I4 | 48 movement recipes (3 used) | animation rules (v0.8.34) | LEFT OUT | MEDIUM | none for the other 45 | #50 |
| I5 | 22 blueprints of proven shots | blueprints-index (v0.8.34) | STARTED | MEDIUM | none a diagram; for stories see S134 | #50 |
| I6 | Matched cuts; every scene has a transition | transitions-overview:19-21 (v0.8.34) | TAKEN | HIGH | same as B10 and B21 | done |
| I7 | 2 or 3 kinds of transition from a fixed list, repeated | faceless-explainer (v0.8.34) | TAKEN | HIGH | the fixed list is `reel.story.ways`; how many of them a reel has is as in B10, which is newer | done |
| I8 | A worker gets only the recipes its scene names | faceless-explainer (v0.8.34) | TAKEN | MEDIUM |  | done |
