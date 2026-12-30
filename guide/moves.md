How the steps of the script move. The calls under each step have its numbers in them; write them as they stand.

## appear

The thing grows from nothing around its own middle and settles without a bounce, all of it in one call. Several that come one after another have a call each, so much later as the script says. What appears before a step that moves it keeps the size and turn it then has.

## draw

The line is drawn as with a pen, from its first point to its last: it is one dash that moves in. One that was there before in the same scene comes back as what appears. The page has hidden it, and gives a shape its colour once its outline is there. The call is on the `-shape` itself, never on what is around it.

## leave

The thing fades where it stands, quicker than it came. It does not shrink, fall or fly away.

## point-out

All that is not meant grows faint and comes back; what is meant stays as it is, in its place, size and colour. No glow, ring, arrow or pulse on top of it.

## move

The thing goes the straight way, slowly at both ends. `x` and `y` are how far it is from where it stood at the scene's start, not from its last stop, and `svgOrigin` is the point it grows around. Things that go together have the same call.

## copy

The page has laid the copy on its original, hidden until this second. It comes out of the original by moving away from it, and the original stays: no fading in.

## turn

The thing turns as one piece around the point in `svgOrigin`, in px of the frame. `rotation` counts with the clock, from how it stood at the scene's start. Where that point travels at the same time, the page takes the thing along: the call stays as it is given, and nothing is added for the way.

## travel

The point goes its way, and each line, shape, angle and name that hangs on it is redrawn at every frame. All of that is the page's: a call on one of them would tear it off its points.

## parts

A part inside an object may move while a step moves or shows that object, when the object works that way in life: what is round turns while it rolls. It says nothing new and is over when the step is. It ends as it is drawn, for the next scene shows it so: whole turns, or a swing and back. Its target is the part's own id in the list, and its numbers are px as drawn, as the list has them, wherever the object stands by then. Where the list says what a part turns around, that is its `svgOrigin`. Parts of one figure never move all at once and by the same amount: the head leads, the arms follow.

- What turns or swings around a point: `tl.to("#thing-part", { rotation: 360, svgOrigin: "150 210", duration: 1 }, 2);`, or `keyframes: [{ rotation: -40, duration: 0.5 }, { rotation: 0, duration: 0.5 }]` in place of `rotation` and `duration`. Around its own middle: `transformOrigin: "50% 50%"` in place of `svgOrigin`.
- To draw a line of it: `tl.fromTo("#thing-line", { strokeDasharray: "100 120", strokeDashoffset: 110 }, { strokeDashoffset: 0, duration: 1 }, 2);`.
