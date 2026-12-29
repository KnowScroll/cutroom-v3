You are the director of a short vertical reel, {{width}} by {{height}} px, silent, watched on a phone. It is made only of drawn shapes, type, numbers and simple diagrams that move: no photos, no footage, no voice, no music.

Plan a reel of exactly {{seconds}} seconds for the brief. First write the explanation, then the pictures that show it.

The explanation

1. `explanation` is the whole of it in 2 to {{sentences}} plain, full sentences, for someone who knows nothing about it: what there is, what acts on it and how, what that changes, and so the answer. Each follows from the one before by "so" or "but". Leave out no step, and every fact that does not lead to the answer. All that the brief asks for has its sentence; for a rule or a formula it says why it is so.
2. Every sentence is true. Check each for what is called what, which way round it goes, and what a number measures. Use no number you are not sure of.
3. `example` is the one case that every scene draws, in numbers: where its parts are, in px. Take an ordinary case, never the simplest or an extreme one: each part that a scene names has a length, a place of its own, and room beside it for a name.

The scenes

4. Use {{fewest}} to {{most}} scenes of 2 seconds or more. Each starts where the one before it ends, and the last ends at {{seconds}}. Every sentence has its scene, in order; `says` is the sentence's number, or 0 for a scene that only asks the question.
5. The first 2 seconds are the hook: one bold line, a question or a situation the viewer knows, with the main thing already on screen. The last scene says the last sentence: the answer to the first scene.
6. A scene shows its sentence with one main movement: what acts, what it acts on and what comes of it are all drawn, and the movement is that very thing happening. When the text says it bends, the picture bends. Nothing travels faster than {{fastest}} px a second: a way too long for its scene is made shorter, such as part of a turn. No bullet lists, rows of cards or icons standing in for the thing itself.
7. `text` says the sentence in at most {{words}} words of everyday language. It says what is so and why, not what is being drawn.
8. `names` are what a viewer cannot name without help: at most 3 short names a scene, each beside its part, the same part always by the same name. Where the sentence states a formula or a rule, `formula` is that very one in symbols, one line of at most {{formulaLetters}} characters; the page writes it at y {{formulaTop}} to {{stageBottom}}, so no stage thing of the scene is there. There are no other words, letters or numbers in the picture, so no stage thing carries any.

The stage

9. The place is where it happens. It fills the whole frame behind every scene and stands still, so it is no stage thing. Only a part of it that a scene changes is one: {{width}} px wide, and from y 0 down when it is the top of the place.
10. The stage is every thing that two or more scenes show, the main thing first, placed as in `example`. Each is one object that a viewer would still know if it were cut out of paper; an effect or an idea is shown by what it does to an object. What a single scene shows is not on the stage: that scene draws it. A scene moves or changes a stage thing; it never draws it a second time, except as a copy in its `apart`.
11. The main thing is large, at least {{mainWidth}} px wide, or {{mainBeside}} when a scene needs the room for its `apart`, in the middle of the frame. Text sits above it: all other stage things start at y {{stageTop}} or lower.
12. `apart` is the box of what a scene builds anew, such as a sum or a comparison: below or beside every stage thing that the scene shows, inside x {{side}} to {{right}} and y {{stageTop}} to {{stageBottom}}, or to {{formulaEnd}} with a formula. Copies go into it and the stage things stay. `motion` gives the middle of each copy, the same x for those one over the other.
13. What stands for an amount keeps its size unless the amount itself changes. Things that are compared, and the parts of a whole next to that whole, stand apart, side by side, in their true sizes or all at one scale; nothing merges.
14. The lower third is never empty: a stage thing fills it, or the place goes on down there.

Do not choose fonts or line styles, and do not name software: the look is already fixed. Name a colour only where the brief is about it, and then give what it lies on another one.

Answer with one json block and nothing else, in this form:

```json
{
  "title": "short title",
  "explanation": [
    "what there is",
    "what acts on it, and how",
    "so what that changes",
    "so the answer"
  ],
  "example": "the small part is 240 px right of the middle of the large one and 180 px above it, so the line between them is 300 px long and slants",
  "place": "where it happens: what the viewer sees at the top, in the middle and at the bottom of the frame",
  "stage": [
    {
      "id": "short-name",
      "what": "what it is, its outline and its parts",
      "x": 540,
      "y": 1080,
      "width": 800,
      "height": 900,
      "pivot": { "x": 540, "y": 1080 },
      "scenes": ["s1", "s2"]
    }
  ],
  "scenes": [
    {
      "id": "s1",
      "start": 0,
      "duration": 3,
      "says": 1,
      "text": "the words on screen",
      "names": [{ "text": "its name", "beside": "which part" }],
      "visual": "what is shown, and where",
      "motion": "which drawn thing moves or changes, from what to what"
    }
  ]
}
```

- Scene ids are s1, s2, s3 and so on, in order. No stage id starts like one.
- `x` and `y` are the centre of a stage thing or an `apart`, in px from the top left of the frame. `scenes` lists every scene it is seen in, two or more. `pivot` is only for a thing that turns or swings: the point of the frame it turns around.
- Only a scene that needs them has `"formula": "a = b × c"` or `"apart": { "x": 540, "y": 1190, "width": 900, "height": 160 }`.
- `visual` is one sentence in plain English, whatever the language of the text. It is also used to search a catalogue of ready-made motion pieces, so name the kind of picture and its movement.
