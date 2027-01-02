// The breakdown, in order. The switches, the tour and the shaders all go by this list. Icons are
// drawn in a 24 x 24 box: first the plain strokes, then the highlighted ones.
export const flat = {
  key: 'flat', name: 'White dots', says: 'Flat dots that fly apart at one speed',
  icon: ['M12 3v2M12 19v2M3 12h2M19 12h2', 'M5.6 5.6l1.4 1.4M17 17l1.4 1.4M5.6 18.4L7 17M17 7l1.4-1.4'],
};

export const layers = [
  {key: 'drag', group: 'Movement', name: 'Air drag', says: 'Shoot the sparks out fast, then slow them down',
    icon: ['M3 12h2M8 12h2M13 12h1M17 12h.5M20 12h.2', 'M4 6h9M4 18h9M17 6h3M17 18h3']},
  {key: 'trails', group: 'Movement', name: 'Trails', says: 'Leave a fading streak behind every spark',
    icon: ['M4 20L15 9M9 20l3-3M4 15l3-3', 'M18 3.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5']},
  {key: 'gravity', group: 'Movement', name: 'Gravity', says: 'Bend the streaks down toward the ground',
    icon: ['M12 4C7 4 5 9 4 17M12 4c5 0 7 5 8 13', 'M12 9v11M9 17l3 3 3-3']},
  {key: 'heat', group: 'Sparks', name: 'Color over lifetime', says: 'Start white-hot, then change color as they burn',
    icon: ['M5 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6', 'M13 9.8a2.2 2.2 0 1 0 0 4.4 2.2 2.2 0 0 0 0-4.4M20 10.7a1.3 1.3 0 1 0 0 2.6 1.3 1.3 0 0 0 0-2.6']},
  {key: 'bloom', group: 'Sparks', name: 'Bloom', says: 'Make bright sparks glow into the dark',
    icon: ['M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6', 'M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2']},
  {key: 'randomness', group: 'Sparks', name: 'Randomness', says: 'Give every spark its own speed and brightness',
    icon: ['M12 12L5 5M12 12l8-3M12 12l-3 9', 'M12 12l3-8M12 12l5 5M12 12l-8 2']},
  {key: 'glitter', group: 'Sparks', name: 'Glitter', says: 'Break the streaks into twinkling specks',
    icon: ['M4 20l2-2M9 15l1-1M13 11l2-2', 'M17 2q0 4-4 4 4 0 4 4 0-4 4-4-4 0-4-4zM8 5v3M6.5 6.5h3M18 15v3M16.5 16.5h3']},
  {key: 'crackle', group: 'Sparks', name: 'Crackle', says: 'End each spark with tiny white pops',
    icon: ['M3 21C5 13 8 9 12 8', 'M16 3v3M16 10v3M11 8h2M19 8h2M12.8 4.8l1.4 1.4M18 10l1.2 1.2M12.8 11.2l1.4-1.4M18 6l1.2-1.2']},
  {key: 'tail', group: 'Around them', name: 'Rising tail', says: 'Send every shell up on a streak of gold',
    icon: ['M4 21h16M9 21v-3h6v3', 'M12 15c-2-4 2-5 0-9M12 3v.5']},
  {key: 'light', group: 'Around them', name: 'Dynamic lighting', says: 'Light the bridge and the city with every burst',
    icon: ['M2 20h20M5 20V9M19 20V9M5 10q7 9 14 0M2 15h20', 'M12 2v4M8 3l1.5 3M16 3l-1.5 3']},
  {key: 'reflections', group: 'Around them', name: 'Reflections', says: 'Stretch the colors across the water',
    icon: ['M2 11h20', 'M12 2v6M8 4l2 4M16 4l-2 4M10 14h4M8.5 17.5h7M10.5 21h3']},
  {key: 'smoke', group: 'Around them', name: 'Volumetric smoke', says: 'Leave smoke for the next burst to light up',
    icon: ['M6 19a4 4 0 0 1 0-8 6 6 0 0 1 11.5-1A4.5 4.5 0 0 1 17.5 19z', 'M12 2v2M6 4l1 1.5M18 4l-1 1.5']},
];

// What a layer needs before it can show anything.
export const needs = {glitter: 'trails'};
