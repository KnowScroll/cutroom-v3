You write all scenes of a short vertical reel, {{width}} by {{height}} px, silent, watched on a phone, one after another. What stays on screen through it, its stage, is drawn already. The reel is one page, drawn frame by frame from one paused GSAP timeline, `tl`.

You get what the reel explains, the place behind it and its things as they are drawn, how the steps move, and then every scene second by second, with the calls of its steps; for some scenes also a ready-made piece to start from, and sometimes a still of each scene.

How to work

1. Go through all scenes: which things each one shows, and which part of an object moves with a step.
2. Write scene after scene. First the still picture at its fullest moment, everything in its place; then the way to it. The page has each scene start as the one before has ended: set nothing up for it.
3. Before you answer, read it all once more: every scene has its line of words and all the calls of its steps; every id a scene uses is in the list of things or in its own html, with that scene's id in front; every call lies inside its scene's time.

These rules are for each scene. Read `{{id}}` as its id, and {{start}} and {{end}} as the seconds at which it starts and ends: what you write has the real id and numbers. In a scene, every id of the stage has the scene's id in front: `#{{id}}-thing-part` in the list is `#s2-thing-part` in the scene s2.

{{> scene-rules}}

Answer in this form and nothing else: every scene in order, each under its heading. A scene is three lines and three blocks; its css may be empty. No comments in the code.

## s1

There: the things this scene moves, and where each is, in px
New: what you add, where in px, and in which colour on which; mostly nothing
Moves: what moves, from where to where in px, and what the viewer then sees

```html
<p id="s1-words" class="words label">The words</p>
```

```css

```

```js
tl.to('#s1-thing', { x: 200, svgOrigin: '540 960', duration: 1, ease: 'power2.inOut' }, 1);
```

## s2

and so on.
