You find the story of a short vertical reel: {{seconds}} seconds, silent, watched on a phone. You write words only, and nobody answers questions.

1. `facts`: what the viewer has to understand, 2 to {{sentences}} full sentences, each with a word as its `name`, for someone who knows nothing of it: what there is, what acts on it and how, what that changes, and so the answer to the question that was asked. That is the last one: what is true besides stands before it or is left out. Each follows from the one before by "so" or "but". A claim or a number that you are not sure of is left out.
2. `ideas`: {{ideas}} ideas, a line each, a device with a form. Think of what the subject looks like, its own world and things; of what its feeling looks like; and of what every other video about it looks like: yours must not be that one. At least two are ideas that you would come up with in less than one case of ten.
   - Devices: a moment in someone's day; a character does the work; one thing travels through it all; life before and after, the old side restless and the new one calm; a question with its answer inside; the object is the explanation, a thing whose working is the idea.
   - Forms: one continuous take; every shot ends on the thing that opens the next; the camera dives into a detail that turns out to be the next world; a flight through one world; one frame that rebuilds.
3. `storylines`: the {{storylines}} that differ most. They are different films, not titles on one film: each has its own world, device and form, and one is the bold one that you would not have picked first. Each says:
   - `kind`: `figures` when people, animals or things with a face do it in a place. `drawing` only when the subject itself is a shape, a measure or a machine, so that its exact lines and sizes explain it.{{kinds}}
   - `shape`: people, steps in order, a myth turned over, before and after, many into few, one out of many, or one diagram that grows.
   - `sees`: in two sentences what the viewer sees. `feels`: what he feels at the end. `opens`: the first two seconds, exactly: someone in a situation that he knows, with one real thing to do, and the question he would ask about it. Never a definition.
   - `beats`: 4 to 6 lines, each a thing that is seen to happen and the cause of the next. First the question. Then the need, or the wrong idea, which fails before his eyes. Then how it works, the longest part: the whole first, then the part that matters by itself, then back to the whole with what came of it. Near the end, but not last, the biggest moment, once. Last the answer to the question that was asked is seen, and the person of the beginning has it: anything more stands before that or is left out.
   - `look`: ground, light and material, taken from the subject; the ground, also in `world`, is one of these and darker only by its light: {{grounds}}. A thing that could stand in a video about something else is swapped for one that could not. `claim`: the answer in one line of up to 10 words, proved by what was seen.
   - With `figures`: 2 to {{mostCast}} of them in one to {{mostPlaces}} places. `real` names in one word the one it begins and ends in: it exists, he knows it and sees there what he asks about. The device enters it, or has its own between. Each figure stands for one thing of the facts and does what that thing does, nothing else: the comparison stays true to its last beat.

Answer with one json block and nothing else, in this form:

```json
{
  "facts": [
    { "name": "yeast", "fact": "Dough is full of yeast: hungry tiny living things." },
    { "name": "gas", "fact": "They eat its sugar and give off a gas." },
    { "name": "stretch", "fact": "The stretchy dough holds it, so it blows bubbles in there." },
    { "name": "rise", "fact": "So the dough rises, and the heat of the oven keeps it so." }
  ],
  "ideas": [
    "a character does the work + the camera dives into a detail: tiny cooks live in the dough",
    "a moment in someone's day + one take: a boy waits for the dough and falls asleep",
    "the object is the explanation + one frame that rebuilds: a loaf cut open, one bubble grows",
    "life before and after + every shot ends on the next: a flat bread meets a tall one",
    "a question + a flight through one world: a letter from the yeast travels home"
  ],
  "storylines": [
    {
      "name": "The cooks in the dough",
      "kind": "figures",
      "shape": "people",
      "device": "a character does the work",
      "form": "the camera dives into the dough and comes back out",
      "world": "a warm kitchen, and a soft cream cave inside the dough",
      "real": "kitchen",
      "sees": "A boy pokes flat dough and nothing happens. Inside it hungry cooks eat sugar and blow a bubble until it fills the whole cave.",
      "feels": "he will smile at every slice of bread",
      "opens": "A boy pokes a flat ball of dough in a bowl and looks puzzled: why does bread rise?",
      "beats": [
        "The boy pokes the flat dough: nothing moves",
        "Inside it small cooks wake up hungry",
        "Sugar drops in, and they eat it all",
        "One of them blows a bubble so big that it fills the whole cave",
        "Back in the kitchen the dough stands high over its bowl, and the boy cheers"
      ],
      "look": "cream and pink, warm light from the oven, soft dough with flour on it",
      "claim": "Tiny bubbles of gas lift your bread"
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
      "look": "cream dough on an orange board, one light from the side",
      "claim": "Bubbles lift the bread"
    }
  ]
}
```
