import * as T from 'three';

// Where the camera stands at each moment. It stays level and only the picture is shifted, as with the
// lenses made for photographing buildings, so towers stay upright however high the bursts are. It
// looks straight at the bridge, or `turn` degrees to the right of that. `down` is how far below the middle
// the horizon lies, where 1 is the bottom edge. `field` is how many degrees it sees from top to bottom, and
// `reach` how far away the point is that it circles when someone takes hold of it.
const pose = ([x, y, z], field, down, {turn = 0, reach = 150} = {}) => ({eye: new T.Vector3(x, y, z), aim: new T.Vector3(x + reach * Math.sin(turn * Math.PI / 180), y, z - reach * Math.cos(turn * Math.PI / 180)), field, down, reach});
const sway = (time, speed, size, start = 0) => size * Math.sin(time * speed + start);

export const views = {
  Bay: t => pose([sway(t, .11, 2.4), 5 + sway(t, .17, .3), -140 + sway(t, .07, 6)], 54, .62),
  Bridge: t => pose([-823 + sway(t, .11, 9), 135 + sway(t, .15, 2.5), -1229], 50, .16, {turn: 63.5}),
  Water: t => pose([sway(t, .11, 1.6), 2.2 + sway(t, .19, .2), -146 + sway(t, .08, 5)], 56, .1),
  Sky: t => pose([sway(t, .09, 30), 190 + sway(t, .13, 10), -330], 60, .2, {reach: 420}),
};

// Where the camera stands at the start and end of each step of the tour.
const sky = t => [[0, 5, -134 - 3 * t], 46, .84];
const shots = {
  flat: [sky(-.5), sky(0)], drag: [sky(0), sky(1)], trails: [sky(1), sky(2)], gravity: [sky(2), sky(3)], heat: [sky(3), sky(4)], bloom: [sky(4), sky(5)], randomness: [sky(5), sky(6)],
  glitter: [[[0, 5, -190], 40, 1.24], [[0, 5, -200], 40, 1.24]],
  crackle: [[[0, 5, -200], 40, 1.24], [[0, 5, -210], 40, 1.24]],
  tail: [[[0, 5, -330], 58, .86], [[0, 5, -346], 58, .86]],
  light: [[[842, 128, -1216], 54, .4, -63.5], [[834, 128, -1220], 54, .4, -63.5]],
  reflections: [[[0, 2.2, -146], 56, .1], [[0, 2.2, -158], 56, .1]],
  smoke: [[[0, 5, -134], 50, .74], [[0, 5, -150], 50, .74]],
};
const mix = (a, b, t) => a + (b - a) * t;
export function shotAt(key, t) {
  const [a, b] = shots[key];
  return pose(a[0].map((value, i) => mix(value, b[0][i], t)), mix(a[1], b[1], t), mix(a[2], b[2], t), {turn: a[3]});
}

// How wide a camera sees. Tall screens see wider so a burst still fits. `free` is the share of the
// screen's width that no panel covers.
export function widen(camera, field, free) {
  const wider = Math.min(1.9, 1 / Math.min(1, camera.aspect * free / 1.05));
  camera.fov = 2 * Math.atan(Math.tan(field * Math.PI / 360) * wider) * 180 / Math.PI;
}
// Lower the horizon in a camera's picture. `room` is how many pixels the picture moves aside as well.
export function shift(camera, down, width, height, room = {x: 0, y: 0}) {
  camera.setViewOffset(width, height, room.x, room.y - down * height / 2, width, height);
}
export function blend(from, to, amount) {
  return {eye: from.eye.clone().lerp(to.eye, amount), aim: from.aim.clone().lerp(to.aim, amount), field: mix(from.field, to.field, amount), down: mix(from.down, to.down, amount), reach: to.reach};
}
