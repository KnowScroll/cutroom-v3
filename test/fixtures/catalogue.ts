/**
 * A small folder of pieces: one that is offered, and two with its words, of which one cannot run and
 * one is a text effect.
 */
export const pieces = [
  {
    name: 'card-line',
    type: 'block',
    title: 'Card Line',
    description: 'A line draws itself, on a graphics card.',
    tags: ['webgpu-shader'],
    source: '',
  },
  {
    name: 'draws-a-line',
    type: 'block',
    title: 'Draws A Line',
    description: 'A line draws itself.',
    tags: ['motion-primitive'],
    offered: true,
    source: '<svg></svg>\n',
  },
  {
    name: 'per-word-rise',
    type: 'component',
    title: 'Per Word Rise',
    description: 'A line draws itself, word by word.',
    tags: ['motion-primitive', 'typography'],
    offered: true,
    source: '<i>words</i>\n',
  },
  {
    name: 'counts-up',
    type: 'component',
    title: 'Counts Up',
    description: 'A number climbs.',
    tags: [],
    offered: true,
    source: '<b>0</b>\n',
  },
];
