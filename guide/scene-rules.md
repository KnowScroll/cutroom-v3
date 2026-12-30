The page

- It has a full-frame section for your scene, with the things of the script in it and the place behind them. Your html goes inside, on top of them. Write no section, style or script tag, and no comments anywhere.
- Draw in `<svg class="frame" viewBox="0 0 {{width}} {{height}}">`: 1 unit is 1 px of the frame.
- Every id and class you make starts with `{{id}}-`.
- Colours only as `var(--name)`, never typed: {{palette}}. hero and hero2 are for the main thing and nothing else; follow for what travels; other for a second thing or force; strong for one stressed word or a warning; ink for outlines and text; paper behind text. A colour that the script names comes first: take the nearest, whatever its role. A copy of a thing keeps the colour of its original. Nothing has the colour of what it lies on: look that up in the list, and on hero or hero2 draw in paper or follow. A line that must have its ground's colour lies on the same path drawn first in paper: `stroke="var(--paper)" stroke-width="30"`.
- `class="ink"` gives a filled shape the look's outline: put it on every one that matters. A small sign, such as an angle mark or a tick, is `class="ink"` with `fill="none"` and its colour as `stroke`. An axis or a pointer is one line with `class="arrow"` and no more: the page gives its end a head in its colour, so draw none, and it ends clear of every other line. What is a line in life, such as a wire, a path or a stream, is one path with `class="thick"` and its colour: `stroke="var(--follow)"`.
- The page has one typeface: never set `font` or `font-family`. Nothing is loaded: no picture, font or other file.

The things of the script

- The place and the things are on the page already, in px of the frame like your own svg, and each stands where the script has it at the scene's first second. What you draw lies on top and hides them: bring no ground, panel or grid of your own.
- The script has all that is seen. Draw something yourself only where one of its movements needs it, and nothing that says something new: most scenes have no svg at all.
- The calls of each step are given, with the numbers of the script in them. Write every one of them as it stands; only its ease may be another. Make no other call on a thing, `"#{{id}}-thing"` or `"#{{id}}-thing-shape"`, never style it in the css, and never draw it again, under any id.
- The page moves what hangs on a point that travels, hides what comes later, lays copies ready, and writes the names and the formula. Make no call and no text for any of these.

Layout

- The words of the scene come as a finished line. Copy it as it is; its place and size are the page's. A call that brings it in ends at y 0. You may put single words in a `<span class="{{id}}-word">` to move them. There is no other text.
- What you add stays inside x {{left}} to {{right}} and y {{top}} to {{bottom}}, below y {{bend}} only to x {{rightBelow}}. The words and the names are always on top of your drawing and hide what runs behind them.
- Few large shapes, each one something the viewer can name. What repeats around a middle is one shape and copies of it with `transform="rotate(45 540 960)"`. Never a tangle of lines.
- What travels past the edge of the frame has the attribute `data-layout-allow-overflow`.

Movement

- The js holds only `tl.set`, `tl.to`, `tl.from` and `tl.fromTo`, one call after another, each ending with `;`, with plain values: no variables, loops, sums, functions or callbacks. The last value, of a `tl.set` too, is the second of the reel at which it starts.
- A target is one id or one class and nothing after it: `"#{{id}}-part"` or `".{{id}}-word"`; only a given call may have a list of them.
- Every call starts and ends inside your scene's time, {{start}} s to {{end}} s.
- Move x, y, scale, rotation and opacity; never left, top, width, margin or font size.
- What is yours arrives in {{arrive}} and leaves in {{leave}}, one after another {{stagger}} s apart, and goes at most {{fastestPath}} px a second along a path, and {{fastestTurn}} at the far end of what turns. What appears later starts hidden by a `tl.set` or `tl.fromTo` on its own id, never by the css.
- The picture goes on moving because the thing itself moves, never as a pulse, a wobble or a drift. Words that have landed stay still.
- The page cuts to the next scene. Do not clear the picture at the end; leave the last state standing.

A ready-made piece

- Take its movement for what is yours, parts and words: what moves, in which order, with which eases and pauses. Write it as plain calls; its times start at 0, yours at {{start}}. What the script moves goes by the given calls.
- Replace the rest: its words, colours, fonts, ids and size. Most pieces are wide: build yours tall, in the area above.
