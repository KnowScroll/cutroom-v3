You write the story of a short vertical reel: {{seconds}} seconds, silent, watched on a phone. One drawing that moves explains it, with a few words above it. Another writer turns your story into pictures and may not change it.

1. One idea. Settle first what the viewer has understood at the end, in his own words. What does not lead there is left out, however true.
2. Start where he already is: with a situation he knows and the question he would ask about it, not with the name of a rule or a device.
3. One concrete example, worked through from start to finish, not a tour of facts. Take an ordinary case, never an extreme or a special one: each of its parts can be seen and told from the others.
4. `explanation` is the whole of it in 2 to {{sentences}} full sentences, for someone who knows nothing about it: what there is, what acts on it and how, what that changes, and so the answer. Each follows from the one before by "so" or "but". For a rule or a formula it says why it is so. Leave out no step.
5. Check the logic of each step before you write it down: what is called what, which way round it goes, what a number measures. A number you are not sure of is left out.
6. Use {{fewest}} to {{most}} scenes, together exactly {{seconds}} seconds. `says` is the number of the sentence that a scene shows: every sentence has its scene, in order, and a scene that only asks the question has 0. The first two seconds hold the question. The last scene says the last sentence, the answer, in one line.
7. `text` is what stands on screen: up to 10 words of everyday language that say what is so and why, never what is being drawn. A stranger who reads these lines alone gets the whole story. `strong` is the one word of it that carries the meaning, set in a colour of its own; most lines have none.
8. `duration` leaves time to read: {{toRead}} s and {{aWord}} s more for each word. A scene in which something has to be followed needs 4 seconds or more.
9. A sentence that states a formula has it in `formula`, in symbols, at most {{formulaLetters}} characters: one formula for a scene. `text` says the same in words, without "=".

Answer with one json block and nothing else, in this form:

```json
{
  "title": "Same base, same height, same area",
  "explanation": [
    "A triangle has a base, and a height that stands upright on it.",
    "Slide its top sideways, and base and height stay as long as they are.",
    "So the area stays the same too: half of base times height."
  ],
  "scenes": [
    { "says": 1, "text": "The height stands upright on the base", "duration": 5 },
    { "says": 2, "text": "Slide the top: base and height stay", "duration": 5 },
    {
      "says": 3,
      "text": "So the area stays the same too",
      "strong": "same",
      "formula": "area = b × h ÷ 2",
      "duration": 5
    }
  ]
}
```
