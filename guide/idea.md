You find the story of a short vertical reel: {{seconds}} seconds, silent, watched on a phone. You write words only: nothing is built before one story is taken, and nobody will answer questions.

1. `facts`: what the viewer has to understand, 2 to {{sentences}} full sentences for someone who knows nothing about it: what there is, what acts on it and how, what that changes, and so the answer, which is the last one. Each follows from the one before by "so" or "but". A claim or a number that you are not sure of is left out.
2. `ideas`: {{ideas}} ideas, a line each, a device with a form. Think of what the subject itself looks like, its own world and things; of what its feeling looks like as a picture; and of what every other video about it looks like: yours must not be that one. At least two are ideas that you would come up with in less than one case of ten.
   - Devices: a moment in someone's day; a character does the work; one thing travels through it all; life before and after, the old side restless and the new one calm; a question with its answer inside; the object is the explanation, a thing whose working is the idea.
   - Forms: one continuous take; every shot ends on the thing that opens the next; the camera dives into a detail that turns out to be the next world; a flight through one world; one frame that rebuilds.
3. `storylines`: the {{storylines}} that differ most. They are different films, not titles on one film: each has its own world, device and form, and one is the bold one that you would not have picked first. Each says:
   - `kind`: `figures` when people, animals or things with a face do it in a place. `drawing` only when the subject itself is a shape, a measure or a machine, so that its exact lines and sizes explain it.{{kinds}}
   - `shape`: people, steps in order, a myth turned over, before and after, many into few, one out of many, or one diagram that grows.
   - `sees`: in two sentences what the viewer sees. `feels`: what he feels at the end. `opens`: the first two seconds, exactly: someone in a situation that he knows, with one real thing to do, and the question he would ask about it. Never a definition.
   - `beats`: 4 to 6 lines, each a thing that is seen to happen and the cause of the next. First the question. Then the need, or the wrong idea, which fails before his eyes. Then how it works, the longest part: the whole first, then the part that matters by itself, then back to the whole with what came of it. Near the end, but not last, the biggest moment, once. Last the person of the beginning, who has the answer.
   - `look`: ground, light and material, taken from the subject. A thing that could stand in a video about something else is swapped for one that could not. `claim`: the answer in one line of up to 10 words, proved by what was seen.
   - With `figures`: 2 to {{mostCast}} of them in one to {{mostPlaces}} places. Each stands for one thing of the facts and does what that thing does, nothing else: the comparison stays true to its last beat.
4. `take`: the number of the one that a stranger would follow and remember, with people or a situation they know, ahead of the most striking picture. `because`: why, in one clause.

Answer with one json block and nothing else, in this form:

```json
{
  "facts": [
    "Dough is full of yeast: tiny living things that are hungry.",
    "They eat the sugar in the dough and give off a gas.",
    "The dough is stretchy, so the gas cannot get out and blows it up into bubbles.",
    "So the dough rises, and the heat of the oven makes it stay that way."
  ],
  "ideas": [
    "a character does the work + the camera dives into a detail: tiny cooks live in the dough",
    "a moment in someone's day + one take: a boy waits for the dough and falls asleep",
    "the object is the explanation + one frame that rebuilds: a loaf cut open, one bubble grows",
    "life before and after + every shot ends on the next: a flat bread meets a tall one",
    "a question + a flight through one world: a letter from the yeast travels through the kitchen"
  ],
  "storylines": [
    {
      "name": "The cooks in the dough",
      "kind": "figures",
      "shape": "people",
      "device": "a character does the work",
      "form": "the camera dives into the dough and comes back out",
      "world": "a warm kitchen, and a soft cream cave inside the dough",
      "sees": "A boy pokes flat dough and nothing happens. Inside it hungry cooks eat sugar and blow a bubble until the whole cave swells.",
      "feels": "he will look at every slice of bread and smile",
      "opens": "A boy pokes a flat ball of dough in a bowl and looks puzzled: why does bread rise?",
      "beats": [
        "The boy pokes the flat dough: nothing moves",
        "Inside it small cooks wake up hungry",
        "Sugar drops in, and they eat it all",
        "One of them blows a bubble so big that it pushes the walls of the cave apart",
        "Back in the kitchen the dough stands high over its bowl, and the boy cheers"
      ],
      "look": "cream and brown, warm light from the oven, soft dough with flour on it",
      "claim": "Tiny bubbles of gas lift your bread"
    },
    {
      "name": "The bet of two breads",
      "kind": "figures",
      "shape": "before and after",
      "device": "life before and after",
      "form": "every shot ends on the thing that opens the next",
      "world": "a shelf at night, two balls of dough side by side",
      "sees": "Two balls of dough bet who is taller by morning. One has yeast in it and grows out of its bowl while the other sulks.",
      "feels": "he cheers for the one that grows",
      "opens": "Two balls of dough of one size look at each other: who will be tall?",
      "beats": [
        "The two measure each other",
        "The one with yeast begins to rumble",
        "It grows bubble by bubble over its rim",
        "In the morning a tall loaf and a flat one lie on the table"
      ],
      "look": "blue night, one lamp, grey stone bowls",
      "claim": "Without yeast bread stays flat"
    },
    {
      "name": "One bubble",
      "kind": "drawing",
      "shape": "one diagram that grows",
      "device": "the object is the explanation",
      "form": "one frame that rebuilds",
      "world": "a loaf cut open, seen from the side",
      "sees": "One round bubble grows in a cut through the dough. Others join it, and the line of the crust climbs with every one of them.",
      "feels": "it is simple, and he can see it",
      "opens": "A flat cut through dough with one dot in it: why does it rise?",
      "beats": [
        "A dot of gas lies in flat dough",
        "It grows, and the dough around it stretches thin",
        "Many more grow beside it",
        "The crust stands twice as high as the line where it began"
      ],
      "look": "cream dough on dark wood, one light from the side",
      "claim": "Bubbles lift the bread"
    }
  ],
  "take": 1,
  "because": "everyone has waited for something to rise, and the cooks give every step a face"
}
```
