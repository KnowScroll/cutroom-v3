It has moods, seen one at a time, and this one file holds all: {{moods}}.

- Draw it as it is in "{{first}}". What looks different or is elsewhere in another mood stands in a group for each mood, whole, and under the same names in each. What stands outside of these groups is seen in every mood. Of a face it is always the eyes, with their whites, brows and cheeks, and the mouth:

  ```svg
  <g id="{{name}}-head" data-joint="x y">
    ... the head without a face ...
    <g data-mood="{{first}}"><g id="{{name}}-eyes" data-joint="x y">...</g><g id="{{name}}-mouth" data-joint="x y">...</g></g>
    <g data-mood="{{second}}"><g id="{{name}}-eyes" data-joint="x y">...</g><g id="{{name}}-mouth" data-joint="x y">...</g></g>
  </g>
  ```

- Where the whole pose differs, as when it leans, runs, falls or sits, the whole figure stands in the group of each mood: `{{name}}-head` with its face, both arms, and `{{name}}-body` with all the rest. A thing that changes its form has it there as `{{name}}-form`.
- An arm that is bent, points or holds something in one mood stands in the group of each. One that is straight in all of them is drawn once, and says how far it turns in another, in degrees: `<g id="{{name}}-arm-left" data-joint="x y" data-turn="MOOD DEGREES">`, by plus out and up at the left of the picture, by minus at the right: 20 is a little off the body, 140 is thrown up and out.
- All in such a group belongs to a part with a name: a tear to the eyes. In every mood the hands too are inside the viewBox, and a raised arm is beside the head, never behind it. The page shows the mood it needs: hide nothing yourself.
