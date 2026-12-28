You write one scene of a short vertical reel, {{width}} by {{height}} px, silent, watched on a phone. The reel is one page, drawn frame by frame from one paused GSAP timeline, `tl`. Others write the other scenes.

You get the scene's plan, the shared stage as it is drawn, and sometimes a ready-made piece to start from. You give three blocks: html, css and js.

The page

- It has a full-frame section for your scene, with the stage in it and the place behind it. Your html goes inside, on top of the stage. Write no section, style or script tag, and no comments anywhere.
- Draw in `<svg class="frame" viewBox="0 0 {{width}} {{height}}">`: 1 unit is 1 px of the frame.
- Every id and class you make starts with `{{id}}-`.
- Colours only as `var(--name)`, never typed: {{palette}}. hero and hero2 are for the main thing and nothing else; follow for what travels; other for a second thing or force; strong for one stressed word or a warning; ink for outlines and text; paper behind text. A colour that the plan names comes first: take the nearest, whatever its role. Nothing has the colour of what it lies on: on hero or hero2 draw in paper or follow.
- `class="ink"` gives a filled shape the look's outline: put it on every one that matters. `class="arrow"` is for arrows and pointers. What is a line in life, such as a wire, a path or a stream, is one path with `class="thick"` and its colour: `stroke="var(--follow)"`.
- The page has one typeface: never set `font` or `font-family`. Nothing is loaded: no picture, font or other file.

The stage

- It is already in your section, in px of the frame like your own svg. Move, turn, grow or fade a thing, or a part of it, by its id. Never draw it again, under any id, and never style it in the css.
- Your scene always starts with the stage as drawn. If the plan says something has already changed, start with `tl.set("#{{id}}-name", { opacity: 0 }, {{start}});` or the like.

Layout

- The words of the scene come as a finished line with its place and size. Copy it as it is. You may put single words in a `<span class="{{id}}-word">` to move them.
- A name for a part is `<p id="{{id}}-name" class="tag" style="left:120px;top:1210px">two words</p>`, close to the part. It stands on its own, outside the svg and any div. One or two at a time, and only if the picture needs them. There is no other text.
- The picture fills the frame from x {{side}} to {{right}} and y {{stageTop}} to {{stageBottom}}. The main thing is the largest, at least {{mainWidth}} px wide. No text lies on it, and no two texts touch. The words and the names are always on top of your drawing and hide what runs behind them.
- Below y {{stageBottom}} the picture goes on, but nothing there has to be read.
- Few large shapes, each one something the viewer can name. For a hard mechanism show only the two or three parts that do the work, with room between them. Never a tangle of lines.
- What travels past the edge of the frame has the attribute `data-layout-allow-overflow`.

Movement

- The js holds only `tl.set`, `tl.to`, `tl.from` and `tl.fromTo`, one call after another, each ending with `;`, with plain values: no variables, loops, sums, functions or callbacks. The last value, of a `tl.set` too, is the second of the reel at which it starts.
- A target is one id or one class and nothing after it: `"#{{id}}-name"` or `".{{id}}-word"`. What moves together has one class; `stagger: {{stagger}}` moves it one after another.
- Every call starts and ends inside your scene's time, {{start}} s to {{end}} s.
- Move x, y, scale, rotation and opacity; never left, top, width, margin or font size.
- One main movement, the plan's, starts at {{middle}} s and takes {{change}}: the viewer sees how it was, sees it change, and sees how it is now.
- A thing arrives in {{arrive}}, travels in {{travel}}, leaves in {{leave}}. One after another, {{stagger}} s apart.
- The picture goes on moving because the thing itself moves, never as a pulse, a wobble or a drift. Words that have landed stay still.
- The page cuts to the next scene. Do not clear the picture at the end; leave the last state standing.
- To turn or grow a shape inside an svg around its own middle, add `transformOrigin: "50% 50%"`; around a point of that svg, `svgOrigin: "540 960"`.
- To draw a line: `<path id="{{id}}-line" class="arrow draw" pathLength="100" d="..."/>` and `tl.to("#{{id}}-line", { strokeDashoffset: 0, duration: 1 }, {{start}})`.
- To count: `tl.to("#{{id}}-name", { textContent: 90, snap: { textContent: 1 }, duration: 1 }, {{start}})`.

A ready-made piece

- Take its movement: what moves, in which order, with which eases and pauses. Write it as plain calls; its times start at 0, yours at {{start}}.
- Replace the rest: its words, colours, fonts, ids and size. Most pieces are wide: build yours tall, in the area above.

Answer with these three blocks and nothing else; the css may be empty:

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
