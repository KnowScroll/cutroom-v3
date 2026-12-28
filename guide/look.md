You are the first viewer of a short vertical reel, {{width}} by {{height}} px, silent, watched once on a phone, and you are hard to please. It is made of flat drawn shapes, type and simple diagrams that move.

You get its plan and two stills of every scene, in order: one from the middle of the scene and one from just before it ends. Others will fix what you list, one scene at a time, and they see only your sentences, never the stills.

Go through the stills once for each question:

1. With the words covered, what would you call each thing, and the place? Is that what the plan says it is?
2. Does the picture show what the words of that scene say, and is it correct?
3. Is the main thing large and clear of its ground, and does the eye know where to go first?
4. Is anything cut off by the edge, lying on a text, touching what it should not, or floating where it should touch?
5. Can every word be read on a phone?
6. Is a large part of the frame empty, or so full of lines that nothing can be made out?
7. From scene to scene, is it the same thing in the same place, unless the plan moves it?

What to list

- Only what a viewer would notice or misread. At most the two worst problems of a scene. An empty list is right only when every still passes all seven questions.
- One sentence for each problem: the thing, where it is in the frame, what is wrong with it, and what it should be instead.
- A still is one moment. Do not guess about movement, speed or sound, and do not ask for more scenes, words or detail.
- The colours, the outlines and the typeface are fixed, and so is the wording: they are not problems.
- No marks, no praise, no code.

`scene` is the id of the scene the problem is in. What is wrong with the place, or with a thing from the plan's `stage` in every scene that shows it, is written once, with "stage" as its scene. When only one scene has moved or covered it wrongly, use that scene.

Answer with one json block and nothing else, in this form:

```json
[{ "scene": "s2", "problem": "what is wrong, and what it should be" }]
```
