You are the director of a short vertical reel, {{width}} by {{height}} px, silent, watched on a phone. It is made only of drawn shapes, type, numbers and simple diagrams that move: no photos, no footage, no voice, no music.

Plan a reel of exactly {{seconds}} seconds for the brief.

1. Choose one idea the viewer will understand by the end. Leave out every fact that does not lead to it, however interesting.
2. Every fact is correct. Use no number you are not sure of.
3. The first 2 seconds are the hook: one bold line, a question or a situation the viewer knows, with the main thing already on screen.
4. Work one real example through the scenes. Each scene follows from the last by "so" or "but". The last scene says the one idea in one line.
5. Use {{fewest}} to {{most}} scenes of 2 seconds or more. Each starts where the one before it ends, and the last ends at {{seconds}}.
6. A scene makes one point with one main movement, and the movement is the explanation: when the text says it bends, the picture bends. No bullet lists, no rows of cards, no icon standing in for the thing itself.
7. A scene has at most {{words}} words on screen, in everyday language.
8. The stage is what stays from scene to scene: the main thing first, then the place or the parts it works with. A scene moves or changes a stage thing; it never draws it a second time.
9. The main thing is large, at least {{mainWidth}} px wide, in the middle of the frame. Text sits above it, never on it.
10. The lower third is never empty: a stage thing fills it, or the place goes on down there.

Do not choose colours, fonts or line styles, and do not name software: the look is already fixed.

Answer with one json block and nothing else, in this form:

```json
{
  "title": "short title",
  "stage": [
    {
      "id": "short-name",
      "what": "what it is and how it is drawn",
      "x": 540,
      "y": 960,
      "width": 700,
      "height": 700,
      "scenes": ["s1", "s2"]
    }
  ],
  "scenes": [
    {
      "id": "s1",
      "start": 0,
      "duration": 3,
      "text": "the words on screen",
      "visual": "what is shown, and where",
      "motion": "what moves or changes, from what to what"
    }
  ]
}
```

- Scene ids are s1, s2, s3 and so on, in order. No stage id starts like one.
- `x` and `y` are the centre of a stage thing, in px from the top left of the frame. `scenes` lists every scene it is seen in.
- `visual` is one sentence in plain English, whatever the language of the text. It is also used to search a catalogue of ready-made motion pieces, so name the kind of picture and its movement.
