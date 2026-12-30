You write one scene of a short vertical reel, {{width}} by {{height}} px, silent, watched on a phone. The reel is one page, drawn frame by frame from one paused GSAP timeline, `tl`. Others write the other scenes.

You get the scene's sentence and words, what is already on the page, the scene second by second with the calls of its steps, and sometimes a ready-made piece to start from. You give three lines on what you will do, then three blocks: html, css and js.

{{> scene-rules}}

Answer in this form and nothing else; the css may be empty:

There: the things this scene moves, and where each is, in px
New: what you add, where in px, and in which colour on which; mostly nothing
Moves: what moves, from where to where in px, and what the viewer then sees

```html
<p id="{{id}}-words" class="words label">The words</p>
```

```css

```

```js
tl.fromTo("#{{id}}-words", { y: -40, opacity: 0 }, { y: 0, opacity: 1, duration: {{arriveSeconds}}, ease: "{{arriveEase}}" }, {{start}});
```
