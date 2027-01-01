import * as T from 'three';
import {Mason} from './mason.mjs';
import {Random} from '../random.mjs';

// The land around the bay: the Marin Headlands where the bridge starts, the Presidio's woods where
// it lands, Twin Peaks behind the city, and the hills on the far shore, with house lights strung along their streets.
export const hilltop = [2900, 268, -2700];

export function genHills(uniforms, dots) {
  const random = new Random(12), corners = Array.from({length: 4096}, () => random.next());
  const noise = (x, z) => {
    const i = Math.floor(x), j = Math.floor(z), a = x - i, b = z - j, u = a * a * (3 - 2 * a), v = b * b * (3 - 2 * b), at = (i, j) => corners[(i & 63) + (j & 63) * 64];
    return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v;
  };
  const rough = (x, z) => { let sum = 0; for (let i = 0, share = .5, size = 1; i < 6; i++, share *= .5, size *= 2.03) sum += share * noise(x * size + i * 9.7, z * size + i * 5.3); return sum; };
  const {smoothstep} = T.MathUtils;
  const far = (x, z) => {
    const inland = -4700 - 260 * Math.sin(x * .0011 + 1) - 380 * rough(x * .0012, 3) - z;
    return inland < 0 ? -4 : 8 + 420 * rough(x * .00062 + 3, z * .0008) ** 1.5 * smoothstep(inland, 0, 1200) + 700 * rough(x * .00036 + 8, 1.5) ** 1.9 * smoothstep(inland, 900, 2600);
  };
  const headlands = (x, z) => {
    const inland = -930 - 150 * Math.sin(z * .0017 + 2) - 240 * rough(z * .002, 5) - x;
    return inland < 0 ? -4 : (70 + 430 * rough(x * .0016, z * .0016) ** 1.6 + 46 * rough(x * .007, z * .007)) * smoothstep(inland, -60, 760) ** .8 + 96 * Math.exp(-(((x + 1290) / 190) ** 2) - ((z + 1400) / 240) ** 2); // the road ends in its side
  };
  const presidio = (x, z) => { const inland = x - 1010 - .5 * Math.max(0, z + 1400); return inland < 0 ? -4 : 4 + (40 + 150 * rough(x * .003, z * .003) + 14 * rough(x * .02, z * .02)) * smoothstep(inland, 0, 420) * smoothstep(-z, -2300, -1700); };
  const peaks = (x, z) => 4 + (hilltop[1] - 4) * Math.exp(-(((x - hilltop[0]) / 640) ** 2) - ((z - hilltop[2]) / 760) ** 2) * (.86 + .28 * rough(x * .003, z * .003));
  const solid = new Mason(), grass = [.055, .062, .05];
  const grid = (height, [x0, x1], [z0, z1], columns, rows) => solid.loft(Array.from({length: columns + 1}, (_, i) => { const x = x0 + (x1 - x0) * i / columns; return Array.from({length: rows + 1}, (_, j) => { const z = z0 + (z1 - z0) * j / rows; return [x, height(x, z), z]; }); }), grass);
  grid(far, [-6500, 6500], [-4600, -7900], 190, 34);
  grid(headlands, [-4200, -900], [-200, -4200], 90, 90);
  grid(presidio, [1000, 3000], [-500, -2320], 90, 80);
  grid(peaks, [1700, 4300], [-900, -4500], 60, 70);
  dots.place.identity();
  const house = (height, x, z, size) => {
    const y = height(x, z), bright = 1.2 + 9 * random.next() ** 3, tone = random.next();
    if (y > 3) dots.add([x, y + 5, z], tone < .68 ? [bright, bright * .60, bright * .24] : tone < .9 ? [bright, bright * .82, bright * .56] : [bright * .75, bright * .9, bright], size);
  };
  // Houses keep to their streets, which follow the slope, and thin out toward the top.
  for (let i = 0; i < 5200; i++) {
    const x = random.range(-4600, 4600), street = Math.floor(random.next() ** 1.7 * 26), z = -4760 - street * 62 - 90 * Math.sin(x * .0021 + street * .6) - 380 * rough(x * .0012, 3);
    if (noise(x * .0031, z * .004 + 7) > .36 + street * .012) house(far, x, z, 2.6);
  }
  for (let i = 0; i < 2600; i++) { const x = hilltop[0] + random.range(-1200, 1300), z = hilltop[2] + random.range(-1500, 1500); if (peaks(x, z) < 190 && Math.abs((x * .8 + z * .6) % 92) < 22) house(peaks, x, z, 2); }
  // A small town below the headlands, by the bay.
  for (let i = 0; i < 900; i++) { const z = random.range(-2100, -3900), x = -980 - 150 * Math.sin(z * .0017 + 2) - 240 * rough(z * .002, 5) - 900 * random.next(); if (headlands(x, z) < 150 && noise(x * .006, z * .006 + 3) > .5) house(headlands, x, z, 1.5); }
  return solid.build(uniforms);
}
