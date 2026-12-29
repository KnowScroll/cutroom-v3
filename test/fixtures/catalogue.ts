/** A small folder of pieces: one that is offered, and one with its words that cannot run. */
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
    name: 'counts-up',
    type: 'component',
    title: 'Counts Up',
    description: 'A number climbs.',
    tags: [],
    offered: true,
    source: '<b>0</b>\n',
  },
];
