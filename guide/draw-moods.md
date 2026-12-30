It has moods. The film shows one of them at a time and goes from one to the other, so this one file holds all: {{moods}}.

- Draw it as it is in "{{first}}".
- What looks different in another mood stands in a group for each mood, whole and in the same place, and has the same names in all of them. What stands outside of these groups is seen in every mood. Of a face it is always the eyes, with their whites, brows and cheeks, and the mouth:

  ```svg
  <g id="{{name}}-head" data-joint="200 280">
    ... the head without a face ...
    <g data-mood="{{first}}"><g id="{{name}}-eyes" data-joint="200 150">...</g><g id="{{name}}-mouth" data-joint="200 220">...</g></g>
    <g data-mood="{{second}}"><g id="{{name}}-eyes" data-joint="200 150">...</g><g id="{{name}}-mouth" data-joint="200 220">...</g></g>
  </g>
  ```

- All that is in such a group belongs to a part with a name, and every mood has the same parts: a tear or a drop of sweat belongs to the eyes. The page shows the mood it needs: hide nothing yourself.
- An arm that hangs is drawn once, outside of these groups, as it is in "{{first}}". When it is held otherwise in another mood, it says how far it turns there, in degrees: `<g id="{{name}}-arm-left" data-joint="90 300" data-turn="{{second}} 140">`. It goes out and up by plus at the left of the picture and by minus at the right: 20 is a little off the body, 140 is thrown up and out. An arm that is thrown up is clear of the head, never behind it. An arm that is bent, points or holds something stands in the group of each mood.
- In every mood all of it, the hands too, stays inside the viewBox: a long arm held out to the side does not.
- A thing that changes its whole form has that form in the group of each mood, as `{{name}}-form`. What stays the same beside it is there once.
