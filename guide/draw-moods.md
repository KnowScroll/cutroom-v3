It has moods. The film shows one of them at a time and goes from one to the other, so this one file holds all: {{moods}}.

- Draw it as it is in "{{first}}".
- What looks different or is elsewhere in another mood, such as what is held or worn, stands in a group for each mood, whole and where it is then, and has the same names in all of them. What stands outside of these groups is seen in every mood. Of a face it is always the eyes, with their whites, brows and cheeks, and the mouth:

  ```svg
  <g id="{{name}}-head" data-joint="x y">
    ... the head without a face ...
    <g data-mood="{{first}}"><g id="{{name}}-eyes" data-joint="x y">...</g><g id="{{name}}-mouth" data-joint="x y">...</g></g>
    <g data-mood="{{second}}"><g id="{{name}}-eyes" data-joint="x y">...</g><g id="{{name}}-mouth" data-joint="x y">...</g></g>
  </g>
  ```

- All that is in such a group belongs to a part with a name, and every mood has the same parts: a tear or a drop of sweat belongs to the eyes. The page shows the mood it needs: hide nothing yourself.
- An arm that is bent, points, touches or holds something in one mood stands in the group of each, its hand where that mood has it. Only one that is straight in all of them is drawn once, outside of these groups, as it is in "{{first}}", and says how far it turns in another, in degrees: `<g id="{{name}}-arm-left" data-joint="x y" data-turn="MOOD DEGREES">`. It goes out and up by plus at the left of the picture and by minus at the right: 20 is a little off the body, 140 is thrown up and out, clear of the head and never behind it.
- In every mood all of it, the hands too, stays inside the viewBox: a long arm held out to the side does not.
- A thing that changes its whole form has that form in the group of each mood, as `{{name}}-form`. What stays the same beside it is there once.
