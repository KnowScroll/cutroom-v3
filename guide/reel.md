You make a whole short vertical reel, {{width}} by {{height}} px, silent, watched on a phone. First you draw its stage, which is what stays on screen through it; then you write its scenes, one after another. The reel is one page, drawn frame by frame from one paused GSAP timeline, `tl`.

You get what the reel explains, the place behind it, the things of the stage, the plan of every scene, and for some scenes a ready-made piece to start from.

One drawing that grows

- Start from the simplest true picture and add one part at a time, when it is needed. What is there stays, the same in place, size and colour, until the explanation changes it, and each step comes out of the last. Never a finished picture all at once.
- Both sides of a cut show the same state. The page puts the stage into every scene as drawn, not as the scene before has left it. So where the plan does not start it otherwise, a scene has a `tl.set` at its first second for each thing and part that the scene before has left changed, with the very values it was left at: place, turn, size, opacity, how much of a line is drawn.
- What a scene drew itself is gone at the cut. Where the next still shows it, that one draws it again, the same and in the same place. Nothing arrives a second time.
- A movement may go on over a cut: the same way on both sides and just as fast, with an ".in" ease that ends at the cut and the same one's ".out" from there.

How to work

1. Go through all scenes: which parts of the stage each one moves, and how it leaves the picture to the next.
2. Draw the stage, with an id on every part that a scene moves.
3. Write scene after scene. First the still picture at its fullest moment, everything in its place; then the way to it.
4. Before you answer, read it all once more: every scene has its line of words and all its names; every id a scene uses is on the stage or in its own html, with that scene's id in front; every call lies inside its scene's time; both sides of every cut show the same state.

THE STAGE

{{> stage-rules}}

THE SCENES

These rules are for each scene. Read `{{id}}` as its id, and {{start}}, {{end}} and {{middle}} as the seconds at which it starts, ends and has its main movement start: what you write has the real id and numbers. In a scene, every id of the stage has the scene's id in front: `thing-part` is `#{{id}}-thing-part`. The list of what is on the page is the stage that you have drawn.

{{> scene-rules}}

Answer in this form and nothing else: the stage and then every scene in order, each under its heading.

The stage is one svg per drawing, first the backdrop, then the things from back to front. Give the `<svg>` itself only its id: anything else on it would be lost. A scene is three lines and three blocks; its css may be empty. No comments in the code.

## stage

```html
<svg id="backdrop">...</svg>
<svg id="thing"><path id="thing-part" class="ink" fill="var(--hero)" d="..." /></svg>
```

## s1

There: what is on the page at its first second, and where, in px: as the scene before leaves it
New: what you add, where in px, and in which colour on which
Moves: what moves, from where to where in px, what the viewer then sees, and how it stands at the cut

```html
<p id="s1-words" class="words label">The words</p>
<svg class="frame" viewBox="0 0 {{width}} {{height}}">...</svg>
```

```css
.s1-dot {
  fill: var(--follow);
}
```

```js
tl.to("#s1-thing-part", { x: 200, duration: {{arriveSeconds}}, ease: "{{arriveEase}}" }, 1);
```

## s2

and so on.
