/** A small catalogue in HyperFrames' shapes: the one piece that may be offered, and one per rule. */
export interface FakePiece {
  name: string;
  type: 'block' | 'component';
  description: string;
  tags: string[];
  /** Its files, by path inside the piece. */
  files: Record<string, string>;
}

const page = (body: string) => `<div class="piece">${body}</div>\n`;

export const pieces: FakePiece[] = [
  {
    name: 'card-tag',
    type: 'block',
    description: 'Needs a graphics card, says its tag.',
    tags: ['webgpu-shader'],
    files: { 'card-tag.html': page('') },
  },
  {
    name: 'card-code',
    type: 'block',
    description: 'Needs a graphics card, says its code.',
    tags: [],
    files: { 'card-code.html': page('<script>navigator.gpu.requestAdapter();</script>') },
  },
  {
    name: 'depth-tag',
    type: 'component',
    description: 'Is 3D, says its tag.',
    tags: ['3d'],
    files: { 'depth-tag.html': page('') },
  },
  {
    name: 'depth-code',
    type: 'component',
    description: 'Is 3D, says its code.',
    tags: [],
    files: { 'depth-code.html': page('<script>new THREE.Scene();</script>') },
  },
  {
    name: 'depth-file',
    type: 'block',
    description: 'Is 3D, say its files.',
    tags: [],
    files: { 'depth-file.html': page(''), 'assets/three.module.min.js': '' },
  },
  {
    name: 'media-file',
    type: 'block',
    description: 'Ships a picture.',
    tags: [],
    files: { 'media-file.html': page(''), 'assets/photo.jpg': '' },
  },
  {
    name: 'media-code',
    type: 'component',
    description: 'Plays a video.',
    tags: [],
    files: { 'media-code.html': page('<video muted></video>') },
  },
  {
    name: 'draws-a-line',
    type: 'component',
    description: 'A line draws itself.',
    tags: ['motion-primitive'],
    files: {
      'draws-a-line.html': page('<!-- a <video> or a three.js canvas may go here --><svg></svg>'),
    },
  },
];
