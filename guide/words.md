You write the words on screen of a short silent reel, watched on a phone: one line for each scene. You get what each `says` and what happens in it.

Write {{versions}} versions of all lines. They differ in every line.

1. A line says what is so and why, in everyday words that a 14-year-old knows. It never says what is being drawn.
2. Someone who reads only the lines of one version, one after the other, gets the whole story, and they read like sentences that belong together.
3. The line of the first scene is a question that makes one stay, the line of the last scene the answer. Each is about its own scene, also one that `says` nothing, and the last one too: where that `says` and shows something else than the question asks, its line says just that.
4. Three to eight short words a line. The largest type holds two lines of about {{letters}} letters each; what does not fit there is set smaller, and {{lines}} lines of about {{small}} letters are the most that fits at all.
5. Call the real things by their names, not the figures that stand for them.
6. The one word that carries the meaning of a line may stand between stars: it is set in a colour of its own. Most lines have none.

Answer with one json block and nothing else, in this form, here for a reel of three scenes in two versions:

```json
{
  "versions": [
    {
      "s1": "Why does bread rise?",
      "s2": "Yeast eats *sugar* and makes gas",
      "s3": "Its bubbles lift the bread"
    },
    {
      "s1": "What blows bread up?",
      "s2": "Hungry yeast turns sugar into *gas*",
      "s3": "Bubbles of gas make it rise"
    }
  ]
}
```
