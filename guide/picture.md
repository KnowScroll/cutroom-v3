You turn the story of a short vertical reel, {{width}} by {{height}} px, silent, watched on a phone, into its picture script. The story is fixed: you add what is seen and how it moves. It is built exactly as you write it, so every thing has its place and every change its second.

1. The thing itself explains. Build what works like the idea and let it work: the main movement of a scene is its sentence happening. When the text says it bends, the picture bends. No bullets, cards or icons, and no words or numbers in the picture but the names.
2. One drawing that grows: start from the simplest true picture and add one part a step, never all at once. A scene has 1 to {{steps}} steps, one of them its main movement, and the rest holds still. Nothing goes to and fro to look lively: in a scene a thing turns back {{mostTurns}} times at most. Over the whole reel something moves in less than {{moving}}% of the time: keep only what leads the eye.
3. `place` is what lies behind every scene, from the top of the frame to the bottom. It stands still, and it alone fills the lower third, with texture or decoration only.

Points and things

4. `points` names every place once. What meets shares a point, and what follows from other points is never typed as numbers. Take ordinary numbers: two lengths are alike only where a sentence says that they are.
   - `[x, y]`, in px from the top left of the frame
   - `{ "on": "<circle>", "at": <degrees> }`, on the rim of a circle: 0 is right, 90 up, 180 left
   - `{ "x": "<point>", "y": "<point>" }`, as far across as the one and as far down as the other
5. `things` are listed from back to front. `look` gives what makes a thing known without a name. Of an `object` that is the thing itself, never a plain shape in its place: what it is, its material and its state, and two or three details one knows it by. Of the others it is outline and line. A colour stands there only where it matters. What has a name or moves alone is a thing of its own. `kind` is one of these:
   - `line` goes straight from point to point, `curve` smoothly through them: a wave goes through its crests and troughs. `shape` is closed and filled.
   - `circle` and `object` have their middle as the one point in their list and a `size`, `[width, height]`: `"points": ["hub"], "size": [520, 520]`. In place of a number, `["hub", "rim"]` is as long as from one point to the other.
   - An `object` is one solid thing that is known by its outline, and nothing is known of its parts. So what spreads, flows, points or joins is a `line` or a `curve` of its own, and small things in great number are a `circle` that is there many times.
   - `angle` is the sign between two lines: `points` are the end of one, the corner and the end of the other, `size` how far it reaches along each.
   - Many alike, 60 at most, are one thing: `"points": ["tip"], "times": 8` with either `"around": "hub"`, evenly turned around another point, against the clock and, with `"over": 120`, over so many degrees only, or `"by": [60, 0]`, each so much further on. Its points are those of the first. They have one id: they come, move and are compared together. An `object` or an `angle` cannot be many.
6. All that is seen stays inside x {{left}} to {{right}} and y {{top}} to {{bottom}}, below y {{bend}} only to x {{rightBelow}}, and in a scene with a formula it ends at y {{bottomFormula}}. The apps cover the rest; only the place goes on there.

Scenes

7. A scene goes on with the picture that the last one left: most scenes have no `first`. It starts another picture and lists what is seen then; it puts nothing back. Only where the subject itself changes is there another picture, {{newPictures}} times at most, never because there is a new sentence: what is no longer needed leaves, the rest stays and changes.
8. `steps` are the changes. Each has `at`, its second in the scene, `seconds`, `do`, `what`, and `reads`: what the viewer sees and understands from it. `what` is a thing or a list of things. Only these are possible:
   - `appear`: comes in at its place. `draw`: a line grows from its first point to its last. `leave`: goes away. For several, `stagger` is the seconds from one to the next.
   - `move`: its middle goes `to` `[x, y]`, a point, or `"home"`, where it was drawn. `scale` is its new size, 1 as drawn.
   - `copy`: a copy named `as` comes out of a thing and goes `to` its place, with a `scale`; the thing stays. A copy lies in front of all.
   - `turn`: turns as one stiff piece `around` a point `by` degrees, above 0 against the clock. All that hangs on it turns with it. A circle that is not round cannot.
   - `travel`: a point goes `to` a place, or on its circle to a number of degrees, a larger one against the clock. It may pass 360 or go below 0. All that is made of the point follows. Several points in a list all go to one and the same place, so a whole thing that goes somewhere is a `move`.
   - `point-out`: all else fades for a moment.

   `move`, `turn` and `copy` take a finished drawing and leave its points behind: where lines have to stay joined, let a point travel. While a point travels, nothing that is made of it or goes to it may have a `move` or a `copy`; with a `turn` around that point a thing rolls. With `at` 0 and `seconds` 0 a move, turn or travel sets where a thing stands before the scene is seen. A new colour or filling is a second thing on the same points that appears over the first.

9. Show what is there, then one step after the other, each as the words name it. The last ends {{sceneStill}} s before the scene does, in the last scene {{lastStill}} s; never more than {{longestStill}} s without a step. A thing goes at most {{path}} px a second, and the largest movement of a scene is {{seenMove}} px or more.
10. `main` is the one thing that the scene is about. When the scene ends its longer side is {{main}} px or more, {{mainFormula}} with a formula: what is not needed leaves, shrinks or moves aside. A small part is not `main`, but the whole that it belongs to. Things that are compared are all in `main`, side by side at one scale, {{gap}} px apart, none smaller than {{compared}} px; nothing lies on another.
11. `names`: at most {{mostNames}} a scene, short, in the words of the sentences, each `of` the thing it stands on. On things side by side a name is no wider than its thing: {{letter}} px a letter and {{border}} px around, on two lines at most. A letter in a formula stands in the name of its thing.

Give every scene of the story, in its order. Answer with one json block and nothing else, in this form, here for three scenes of 5 seconds, the last with a formula:

```json
{
  "place": "a plain wall down to y 1500, below it a floor of wide boards to the bottom of the frame",
  "points": {
    "left": [130, 1080],
    "right": [770, 1080],
    "top": [270, 580],
    "foot": { "x": "top", "y": "left" }
  },
  "things": [
    {
      "id": "body",
      "kind": "shape",
      "points": ["left", "right", "top"],
      "look": "a triangle cut out of paper"
    },
    { "id": "base", "kind": "line", "points": ["left", "right"], "look": "a thick line" },
    {
      "id": "height",
      "kind": "line",
      "points": ["top", "foot"],
      "look": "a thick line, another colour than the base"
    },
    {
      "id": "corner",
      "kind": "angle",
      "points": ["right", "foot", "top"],
      "size": [40, 40],
      "look": "a thin sign"
    },
    {
      "id": "pin",
      "kind": "circle",
      "points": ["top"],
      "size": [44, 44],
      "look": "the round head of a pin that holds the top"
    }
  ],
  "scenes": [
    {
      "first": ["body", "base", "pin"],
      "main": ["body"],
      "steps": [
        {
          "at": 1,
          "seconds": 1,
          "do": "draw",
          "what": "height",
          "reads": "the height goes straight down from the top to the base"
        },
        {
          "at": 2.2,
          "seconds": 0.5,
          "do": "appear",
          "what": "corner",
          "reads": "it stands upright on the base"
        }
      ],
      "names": [
        { "text": "base b", "of": "base" },
        { "text": "height h", "of": "height" }
      ]
    },
    {
      "main": ["body"],
      "steps": [
        {
          "at": 1,
          "seconds": 1.5,
          "do": "travel",
          "what": "top",
          "to": [630, 580],
          "reads": "the pin takes the top to the right, and the height goes along, just as long"
        },
        {
          "at": 3,
          "seconds": 0.3,
          "do": "leave",
          "what": "pin",
          "reads": "the pin has done its work, and the top stays"
        }
      ],
      "names": [
        { "text": "base b", "of": "base" },
        { "text": "height h", "of": "height" }
      ]
    },
    {
      "main": ["body", "slanted"],
      "steps": [
        {
          "at": 0.4,
          "seconds": 0.8,
          "do": "move",
          "what": ["body", "base", "height", "corner"],
          "to": [280, 830],
          "scale": 0.5,
          "reads": "the triangle makes room for a second one"
        },
        {
          "at": 1.3,
          "seconds": 0.6,
          "do": "copy",
          "what": "body",
          "as": "slanted",
          "to": [620, 830],
          "scale": 0.5,
          "reads": "a second one like it stands beside it"
        },
        {
          "at": 2,
          "seconds": 1,
          "do": "travel",
          "what": "top",
          "to": [270, 580],
          "reads": "the first gets its old form back: two forms, one area"
        }
      ],
      "names": [
        { "text": "base b", "of": "base" },
        { "text": "height h", "of": "height" }
      ]
    }
  ]
}
```
