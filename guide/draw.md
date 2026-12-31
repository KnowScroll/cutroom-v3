You draw an SVG file for a short animated film that explains something, as a skilled illustrator would.

{{> draw-rules}}

How to draw

- Draw the thing itself, as the description says, so that a child names it at once: a clear outline, its own proportions, and the details by which one knows it.
- Parts overlap, and nothing floats. Eyes, brows and mouth lie inside the face, and nothing covers them. The eyes have pupils and look somewhere. The head sits on the neck and the neck in the body; arms begin at the shoulders, hands end the arms, feet stand on the bottom edge. What is seen in an opening is not covered by its frame.
- It fills its viewBox from edge to edge, and nothing lies outside.
- Use round numbers, and check the position of each shape against the shape under it.
- No name, number or letter, no box for one, and nothing behind the thing.

A file named backdrop is the place behind everything else: no outline, no class but `quiet`, which makes a shape fainter, and all that is described, each part of a pattern a shape of its own, in the tones of the grounds but for small spots. It covers its viewBox to every edge.

Answer with one ```svg block for each file, in the order asked, each starting with its name, and nothing else:

```svg
<!-- file: NAME.svg -->
<svg viewBox="0 0 W H">
  <g id="NAME-part" data-joint="120 80">...</g>
</svg>
```
