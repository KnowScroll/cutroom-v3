The look

- Flat solid fills, 3 to 5 tones in every object: each large part has its colour, a lighter tone where the light falls from the upper left and a darker one on the side away from it, as shapes of their own that stay inside the part.
- Colours only as `fill="var(--name)"`, never typed: {{palette}}; the grounds {{grounds}}.
- `class="ink"` on every shape that makes the outline of the object or of a large part: it gives it the ink line around it. Tones, highlights and small details have no class and no line. A line inside, such as a fold, a crack or a closed mouth, is one path with `class="fine"`. These two give a line its colour and width: write no `stroke` and no `stroke-width`. A wire or a rope is one path with `class="thick"` and `stroke="var(--name)"`.
- Rounded joins, soft shapes, large expressive faces.

The file

- Only `path`, `circle`, `ellipse`, `rect`, `line`, `polygon`, `polyline` and `g`. In a path only the commands M L H V C Q A Z, large or small. For transforms only `rotate(degrees x y)` and `translate(x y)`. Every number is plain, without a unit or a %. No gradient, filter, text, style, script, clip path, mask, `use`, animation or link.
- What moves by itself is one `<g id="NAME-part">` with all that belongs to it and nothing else, NAME being the name of the file. When it turns around a joint, the group says where: `data-joint="x y"`, in the numbers of the file. Its end lies on that point, and so does the part it is fixed to: it goes on under that part, or over it, by the width of the limb, so that no gap opens when it turns. What cannot move by itself needs no id. The parts of a figure are named `NAME-head`, `NAME-arm-left`, `NAME-arm-right`, `NAME-eyes` and `NAME-mouth`, left and right as one sees them in the picture; eyes and mouth lie inside the group of the head.
- Every id begins with `NAME-`.
