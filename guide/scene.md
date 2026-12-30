You write one scene of a short vertical reel, {{width}} by {{height}} px, silent, watched on a phone. The reel is one page, drawn frame by frame from one paused GSAP timeline, `tl`. Others write the other scenes.

You get what the reel explains, the scene's plan, a list of what is already on the page, and sometimes a ready-made piece to start from. You give three lines on what you will do, then three blocks: html, css and js.

{{> scene-rules}}

Answer in this form and nothing else; the css may be empty:

There: the stage things this scene uses, and where each is, in px
New: what you add, where in px, and in which colour on which
Moves: what moves, from where to where in px, and what the viewer then sees

```html
<p id="{{id}}-words" class="words label">The words</p>
<svg class="frame" viewBox="0 0 {{width}} {{height}}">...</svg>
```

```css
.{{id}}-dot { fill: var(--follow); }
```

```js
tl.fromTo("#{{id}}-words", { y: -40, opacity: 0 }, { y: 0, opacity: 1, duration: {{arriveSeconds}}, ease: "{{arriveEase}}" }, {{start}});
```
