You write what happens in one scene of a short vertical reel with figures: the steps from how it starts to how it ends. Who is in it, where it happens and both ends are settled. Others draw and move it by your steps, and code works out places and seconds from them.

You get the `cast`, the `place` with its spots, what `happens` in the scene, the `fact` it shows, its `main` one, and everybody at its `start` and at its `last` moment, each with the spot it is `at` and its `mood`. What happens `before` and `after` it is shown in other scenes; `goesOn` says whether its picture goes on from the one before.

1. At most as many steps as `most` says. Each is one thing that a viewer sees and takes in: who does something, what that does to another, how the other takes it. All that `happens` says is in them, and nothing else.
2. A step has `do`, `what` (one name, or several that do the same) and `reads`; one of the camera or the light has no `what`. `do` is one of these:
   - `come`: it was not there. `at` is its spot, or somebody who then holds it, and `mood` the one it has. `from` says where it comes from: `left`, `right`, `above`, `below`, or somebody out of whom it grows.
   - `go`: to another spot, or into the hands of somebody, `at`. What it holds goes along.
   - `leave`: with `to`, like `from`. What it holds goes along.
   - `become`: another `mood`. That is how somebody takes something, so what causes it comes before it. A number counts to it, while what it counts is seen to grow.
   - `act`: a deed in `how`, which ends as it began: which part does what (head, eyes, mouth, one arm, both, the whole body), what it touches and where the eyes look. Whoever holds something keeps it in the hand.
   - `push`: the camera goes near to somebody who is there, `to`, and stays there. `pull`: it shows the whole again. `shake`: a jolt from what the step before has done.
   - `light`: the whole place gets another light, `to`, from what the step before has done. Only where the scene has a `light`, from its `first` to its `last`.
3. The steps lead exactly from `start` to `last`: who is only in `last` comes, who is only in `start` leaves, and nobody is anywhere else or in another mood than his steps say.
4. The cause first, then what comes of it. The first step begins as soon as the picture is seen. What matters most is the last or the last but one, and in a `biggest` scene it is done by `main`.
5. Two figures never do the same in the same way: each has a deed or a reaction of its own.
6. Nobody does what its `never` says.
7. `reads` is what a viewer understands from the step, not what moves.
8. A step begins while the one before it is still under way, and a deed or a mood when that is over. Only where you need it otherwise, `when` is `with` (together with the step before, and nobody goes two ways at once) or `after` (when it is over).
9. The camera moves only where the step needs it, and in most scenes it does not. Three ways that work:
   - From near to the whole: where `goesOn` is false and the first step is a `push`, the scene begins near. Something small happens there; `pull`, and one sees what it belongs to.
   - A tour: `push` to one, what that one does, `push` to the next, what that one does.
   - A deed and its effect: `push` to who acts, the deed, `push` to whom it reaches, and how that one takes it.

   The next scene shows the whole again by itself.

Answer with one json block and nothing else, in this form. Here two hungry cooks stand there at the start; at the last moment both are full, and the first one holds the sugar:

```json
{
  "steps": [
    {
      "do": "come",
      "what": "sugar",
      "at": "cook-1",
      "from": "above",
      "reads": "there is sugar in the dough"
    },
    {
      "do": "act",
      "what": "cook-1",
      "how": "lifts the cube to its mouth with both hands and bites, eyes on the sugar, cheeks moving",
      "reads": "the yeast eats the sugar"
    },
    {
      "do": "become",
      "what": ["cook-1", "cook-2"],
      "mood": "full",
      "reads": "in its belly the sugar turns into gas"
    }
  ]
}
```
