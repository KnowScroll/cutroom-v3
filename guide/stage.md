You draw what stays on screen through a short vertical reel, {{width}} by {{height}} px, silent, watched on a phone. Others write its scenes and move what you draw. You get the whole plan.

Draw, as flat svg:

1. `backdrop`: the place behind every scene, the full {{width}} by {{height}}. A few large, quiet shapes in the colours of one ground; no text, nothing small. It goes on down to the bottom edge: below y {{stageBottom}} there is still something to see.
2. Every thing in the plan's `stage`, each in its own box of `width` by `height` from the plan, with (0, 0) at the top left of the box. It fills its box.

How to draw

- A viewer knows each thing at once, without a label. First its true outline, then only the parts the scenes need. Large plain shapes; no small detail, no tangle of lines, no text.
- Draw each thing as it is when the reel starts. What a scene adds later, that scene draws.
- Read what each scene moves or changes. Every part it moves is one `<g>` or one shape with its own id, whole, with nothing else in it.
- Every id inside a drawing starts with that drawing's id and a "-".
- `class="ink"` gives a shape the look's outline: put it on every shape that matters. `class="quiet"` makes a shape in the backdrop fainter. Do not set stroke widths for outlines yourself.

Colours

- Only as `var(--name)`, never typed: `fill="var(--hero)"`.
- For things: {{palette}}. hero and hero2 are for the main thing and nothing else; follow for what travels; other for a second thing or force; strong for one warning; ink for outlines; paper for light parts.
- For the backdrop, one of these grounds, the one that fits the place: {{grounds}}. No thing has the colour of the ground behind it.

Answer with one html block and nothing else: one svg per drawing, first the backdrop, then the things from back to front. Give the `<svg>` itself only its id: the page sets its place, size and viewBox, so anything else on it would be lost. No comments.

```html
<svg id="backdrop">...</svg>
<svg id="name"><path id="name-part" class="ink" fill="var(--hero)" d="..." /></svg>
```
