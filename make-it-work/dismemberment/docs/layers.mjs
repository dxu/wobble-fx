// The breakdown, in order: what each layer is called, and what it does in one sentence. `icon` is drawn on a grid of 24 x 24.
export const layers = [
  {
    key: 'zones',
    name: 'Hitboxes',
    says: 'Bullets test these invisible shapes to see what they hit',
    icon: 'M12 2a3 3 0 1 0 0 6 3 3 0 0 0 0-6M8.500 10h7v6h-7zM5 10.500v6M19 10.500v6M10 18.500V22M14 18.500V22',
  },
  {
    key: 'reaction',
    name: 'Hit reaction',
    says: 'Each hit shoves him off his walk, and springs pull him back',
    icon: 'M3 12h5M5.500 9.500 8 12l-2.500 2.500M14 21c-3-4-3-13 1-18M18 20c-2-4-2-11 1-15',
  },
  {
    key: 'wounds',
    name: 'Wound mask',
    says: "Nothing is dug out. Skin inside the ball just isn't drawn",
    icon: 'M21 12a9 9 0 1 1-9-9M12 3a4 4 0 0 0 4 5 4 4 0 0 0 5 4',
  },
  {
    key: 'depth',
    name: 'Body layers',
    says: "He's built in layers, and deeper holes show deeper ones",
    icon: 'M3 6c6-3 12-3 18 0M3 11c6-3 12-3 18 0M3 16c6-3 12-3 18 0M9 21c2-.700 4-.700 6 0',
  },
  {
    key: 'cracks',
    name: 'Pre-fracturing',
    says: "He's cut into pieces ahead of time. Hits let some of them go",
    icon: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M11 3l-1 5.500 3.500 3-2.500 4 1 5.500M10 8.500 4.500 7.500M13.500 11.500l7.500-1M11 15.500l-6 2',
  },
  {
    key: 'support',
    name: 'Support',
    says: "Pieces that aren't connected to the rest fall off",
    icon: 'M5 2.500h6v5H5zM14.500 8h5v5h-5zM17 16v5M14.500 18.500 17 21l2.500-2.500M3 11h7.500v10H3zM8 7.500V11',
  },
  {
    key: 'split',
    name: 'Dismemberment',
    says: 'The game hides his arm and drops a loose copy',
    icon: 'M3 8h6l3 3M3 14h7M21 8h-5l-2 3M21 14h-7M12 3v3M12 17v4',
  },
  {
    key: 'ragdoll',
    name: 'Ragdoll',
    says: 'Animation lets go of the arm, and physics takes over',
    icon: 'M4 4c8 0 13 5 13 13M13.500 14l3.500 3.500 3.500-3.500M4 9v.1M8 11v.1M10.500 15v.1',
  },
  {
    key: 'cap',
    name: 'Stump caps',
    says: 'Game models are hollow, so a lid closes the cut',
    icon: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M12 12 6 6.500M12 12l6-5.500M12 12v8M12 12l-8 2M12 12l8 2',
  },
  {
    key: 'strands',
    name: 'Goo strands',
    says: 'Strings hold both ends, and snap when pulled too far',
    icon: 'M4 3v18M20 3v18M4 7c6 3 10 3 16 0M4 12h16M4 17c6-3 10-3 16 0',
  },
  {
    key: 'splatter',
    name: 'Splatter',
    says: 'Every drop that lands paints a spot on the ground',
    icon: 'M12 3c3 4.500 5 6.500 5 9a5 5 0 0 1-10 0c0-2.500 2-4.500 5-9M3 20h4M10 21h5M18 19.500h3',
  },
  {
    key: 'rope',
    name: 'Rope physics',
    says: "The cord is a row of dots that can't drift apart",
    icon: 'M3 3h6M6 3c-1 6 7 4 8 10M14 13a4 4 0 1 0 .1 0M14 17v.1',
  },
  {
    key: 'movement',
    name: 'Locomotion',
    says: 'Each lost leg switches him to another way of moving',
    icon: 'M3 20c2-7 4-7 6 0 2-9 5-9 7 0M16 20c1.500-4 3-4 5 0M4 5h9M10.500 2.500 13 5l-2.500 2.500',
  },
  {
    key: 'slicing',
    name: 'Mesh slicing',
    says: 'A flat plane cuts the mesh, and a lid closes both sides',
    icon: 'M4.500 10A8 8 0 0 1 19 6.500zM19.500 14A8 8 0 0 1 5 17.500zM2 15.500 22 8.500',
  },
];
// A layer shows nothing unless one of these is on, too: holes come from shots, and limbs come off by a shot or a blade.
export const needs = {
  depth: ['wounds', 'slicing'],
  cracks: ['wounds'],
  support: ['cracks'],
  split: ['wounds'],
  ragdoll: ['split', 'slicing'],
  cap: ['split', 'slicing'],
  strands: ['split', 'slicing'],
  splatter: ['wounds', 'slicing'],
  rope: ['wounds'],
  movement: ['split', 'slicing'],
};
