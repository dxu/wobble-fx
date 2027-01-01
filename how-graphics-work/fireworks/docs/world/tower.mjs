// A tower of the Golden Gate Bridge, in metres, standing at the origin of its own space: x runs along the
// bridge, y up, and z across it. The legs and the beams have the sizes on goldengate.org. How high the beams
// sit, how the legs step in and how their ribs run is measured from photos.
export const half = 13.7, top = 227; // from the middle of the road to the middle of a leg, and how high it is
const orange = [.42, .1, .058], concrete = [.12, .115, .105];
// The legs get thinner in steps: from one height to another, their size along the bridge and across it.
const steps = [[17, 75, 16.4, 10.4], [75, 122, 15, 9.4], [122, 161, 13.4, 8.5], [161, 193, 11.8, 7.7], [193, 224, 10.4, 7]];
// The four beams over the road: where each begins and ends, and how thick it is.
const beams = [[108, 122, 8], [149.5, 161, 7.2], [182.5, 193, 6.4], [213.4, 224, 5.8]];
// Every corner of a leg steps back twice, and that makes its ribs: how far in from the front, and from the side.
const ribs = [[0, 2.3], [1.15, 1.15], [2.5, 0]];
const legAt = y => steps.find(([, high]) => y <= high) ?? steps.at(-1);
const gapAt = low => 2 * half - legAt(low + 1)[3]; // from one leg to the other

export function buildTower(solid, wires, x) {
  // All four quarters of a tower are alike.
  solid.open = ([px, py, pz], [nx, ny, nz]) => openAt([Math.abs(px - x), py, Math.abs(pz)], [(px < x ? -1 : 1) * nx, ny, (pz < 0 ? -1 : 1) * nz]);
  // The skin of a leg between two heights, whose size may change on the way.
  const skin = (z, below, above, low, high, more) => below.forEach(([u, v], i) => {
    const next = (i + 1) % below.length, [s, t] = below[next], [p, q] = above[i], [m, n] = above[next];
    solid.quad([x + u, low, z + v], [x + s, low, z + t], [x + m, high, z + n], [x + p, high, z + q], orange, undefined, more);
  });
  for (const z of [-half, half]) {
    solid.box([x, 5, z], [30, 16, 27], concrete);
    solid.box([x, 13.6, z], [25, 3, 19], concrete);
    solid.box([x, 15.6, z], [19.5, 3, 13.5], orange, {top: .9});
    steps.forEach(([low, high, along, across], i) => {
      const around = outline(along / 2, across / 2), rows = Math.ceil((high - low) / 3.4), at = row => low + (high - low) * row / rows, after = steps[i + 1];
      for (let row = 0; row < rows; row++) skin(z, around, around, at(row), at(row + 1), [at(row) - low, high - at(row + 1)]);
      // Where a leg gets thinner, its plates lean in, and a little higher a railed walkway runs around it.
      const above = after ? outline(after[2] / 2, after[3] / 2) : outline(along / 2 - 1.1, across / 2 - .9);
      skin(z, around, above, high, high + (after ? 1.9 : 1.2));
      if (after) walkway(solid, wires, x, z, high + 7.2, after[2] / 2, after[3] / 2);
    });
    // The housing over each cable, and the small lookout with the beacon.
    solid.box([x, 225, z], [8.2, 1.6, 5.2], orange);
    solid.box([x, 228.2, z], [6.4, 5, 4.2], orange, {top: .5});
    solid.box([x, 232.2, z], [2.4, 3.2, 2], orange, {top: .8});
    walkway(solid, wires, x, z, 225.4, 4.1, 2.6);
    walkway(solid, wires, x, z, 233.7, .9, .8, .5);
    // Pipes and a ladder in the corners of the ribs.
    for (const side of [-1, 1]) for (const [u, v, thick] of [[2.62, 1.3, .16], [1.3, 2.42, .12]]) steps.forEach(([low, high, along, across]) => wires.line([x + side * (along / 2 - u), low, z + across / 2 - v], [x + side * (along / 2 - u), high, z + across / 2 - v], thick, .62));
  }
  // A railing along the top of the highest beam.
  for (const side of [-2.6, 2.6]) rail(wires, [x + side, 224, -half + 3], [x + side, 224, half - 3]);
  for (const [low, high, thick] of beams) {
    const gap = gapAt(low), y = (low + high) / 2, wide = gap * .74, tall = high - low - 3.4, back = thick / 2 - .75;
    solid.box([x, y, 0], [2 * back, high - low, gap + 1], orange);
    for (const edge of [low + .85, high - .85]) solid.box([x, edge, 0], [thick, 1.7, gap + 1], orange);
    for (const way of [-1, 1]) solid.box([x, y, way * (gap + wide) / 4], [thick, high - low - .2, (gap - wide) / 2], orange);
    // Eight upright folds, pointed at both ends.
    for (const front of [-1, 1]) for (let i = 0; i < 8; i++) {
      const at = (out, up, side) => [x + front * (back + out), y + up, front * side], a = (i / 8 - .5) * wide, b = a + wide / 8, m = (a + b) / 2, h = tall / 2;
      solid.quad(at(0, -h, b), at(.95, .9 - h, m), at(.95, h - .9, m), at(0, h, b), orange);
      solid.quad(at(.95, .9 - h, m), at(0, -h, a), at(0, h, a), at(.95, h - .9, m), orange);
      solid.quad(at(0, h, b), at(.95, h - .9, m), at(0, h, a), at(0, h, a), orange);
      solid.quad(at(0, -h, a), at(.95, .9 - h, m), at(0, -h, b), at(0, -h, b), orange);
    }
    for (const [wide, tall, deep] of brackets) for (const way of [-1, 1]) solid.box([x, low - tall / 2, way * (gap - wide) / 2], [thick * deep, tall, wide], orange);
  }
  // Crosses between the legs under the road.
  for (const side of [-5.4, 5.4]) {
    for (const [low, high] of [[19, 41], [44, 66]]) for (const way of [-1, 1]) solid.beam([x + side, low, -way * 9], [x + side, high, way * 9], 2.5, 1.7, orange);
    for (const y of [42.5, 67]) solid.box([x + side, y, 0], [1.9, 2.6, 19], orange);
  }
  solid.open = null;
}
// A narrow walkway around a leg, with its railing. `u` and `v` are half the size of what it goes around.
function walkway(solid, wires, x, z, y, u, v, wide = 1) {
  const a = u + wide, b = v + wide, ring = [[-a, -b], [a, -b], [a, b], [-a, b]];
  for (const way of [-1, 1]) {
    solid.box([x, y, z + way * (v + wide / 2)], [2 * a, .22, wide], orange);
    solid.box([x + way * (u + wide / 2), y, z], [wide, .22, 2 * v], orange);
  }
  ring.forEach(([p, q], i) => { const [s, t] = ring[(i + 1) % 4]; rail(wires, [x + p, y, z + q], [x + s, y, z + t]); });
}
// Two rails and their posts, from one place to another.
export function rail(wires, [ax, ay, az], [bx, by, bz], every = 1.6, tall = 1.15) {
  const posts = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / every));
  for (const up of [tall, tall * .52]) wires.line([ax, ay + up, az], [bx, by + up, bz], .09, .55);
  for (let i = 0; i <= posts; i++) { const t = i / posts, at = [ax + (bx - ax) * t, ay + (by - ay) * t, az + (bz - az) * t]; wires.line(at, [at[0], at[1] + tall, at[2]], .1, .55); }
}
// The upper corners of each opening step in: how far across, how far down, and how thick next to the beam.
const brackets = [[4.9, 1, .94], [3.7, 2.3, .86], [2.5, 4.1, .78], [1.4, 6.6, .7]];

// Half the size of a leg becomes its outline, counterclockwise from above as x and z go.
function outline(a, b) {
  const corner = ribs.flatMap(([front, side], i) => i ? [[a - front, b - ribs[i - 1][1]], [a - front, b - side]] : [[a - front, b - side]]);
  const turned = corner.toReversed();
  return [...corner.map(([u, v]) => [u, -v]).toReversed(), ...corner, ...turned.map(([u, v]) => [-u, v]), ...corner.map(([u, v]) => [-u, -v])].toReversed();
}

// ── Shade ── What stands in the way of the light around a tower, as boxes: a middle and half a size.
const openAt = (() => {
  const legs = ([low, high, along, across]) => [-half, half].flatMap(z => ribs.map(([front, side]) => [[0, (low + high) / 2, z], [along / 2 - front, (high - low) / 2, across / 2 - side]]));
  const boxes = [
    ...steps.flatMap(legs), [[0, 74, 0], [400, 1.2, half]],
    ...beams.flatMap(([low, high, thick]) => [
      [[0, (low + high) / 2, 0], [thick / 2, (high - low) / 2, half]],
      ...brackets.flatMap(([wide, tall, deep]) => [-1, 1].map(way => [[0, low - tall / 2, way * (gapAt(low) - wide) / 2], [thick * deep / 2, tall / 2, wide / 2]])),
    ]),
  ];
  // Rays in every direction, more of them straight out than along the wall.
  const ways = Array.from({length: 40}, (_, i) => { const up = Math.sqrt((i + .5) / 40), turn = i * 2.39996, flat = Math.sqrt(1 - up * up); return [flat * Math.cos(turn), flat * Math.sin(turn), up]; });
  const known = new Map();
  function look(at, [nx, ny, nz]) {
    const [sx, sy, sz] = Math.abs(ny) > .9 ? [1, 0, 0] : [0, 1, 0], along = [ny * sz - nz * sy, nz * sx - nx * sz, nx * sy - ny * sx], size = Math.hypot(...along), [ax, ay, az] = along.map(value => value / size);
    const [bx, by, bz] = [ny * az - nz * ay, nz * ax - nx * az, nx * ay - ny * ax], from = [at[0] + nx * .12, at[1] + ny * .12, at[2] + nz * .12];
    let seen = 0;
    for (const [u, v, w] of ways) {
      const way = [ax * u + bx * v + nx * w, ay * u + by * v + ny * w, az * u + bz * v + nz * w];
      let free = 1;
      for (const [middle, size] of boxes) {
        let near = 0, far = 45;
        for (let k = 0; k < 3 && near < far; k++) {
          const turn = 1 / (way[k] || 1e-9), m = (middle[k] - from[k]) * turn, r = Math.abs(size[k] * turn);
          near = Math.max(near, m - r); far = Math.min(far, m + r);
        }
        if (far - near > .02) free = Math.min(free, near / 45);
      }
      seen += free;
    }
    return seen / ways.length;
  }
  // How much of its surroundings a place on the wall sees, from 0 to 1.
  return (at, normal) => {
    const key = [...at, ...normal].map(value => Math.round(value * 20)).join();
    if (!known.has(key)) known.set(key, look(at, normal));
    return known.get(key);
  };
})();

// The same for a shader, but only the leg's step at the height of the place that's lit: how much of a lamp's
// light gets to `at`, a place measured from its tower. `toward` points to the lamp, `far` is how far away it is
// and `wide` how wide. A wide lamp's shadows get softer the farther they fall.
const list = rows => rows.map(row => `vec4(${row.map(value => value.toFixed(3)).join()})`).join();
export const towerShade = `
const vec4 legSteps[${steps.length}] = vec4[](${list(steps)});
const vec4 beamSteps[${beams.length}] = vec4[](${list(beams.map(([low, high, thick]) => [low, high, thick / 2, 0]))});
// Where the ray gets into a box, and how long it stays inside. That's below 0 if it misses.
vec2 through(vec3 from, vec3 turn, vec3 middle, vec3 size, float far) {
  vec3 m = (middle - from) * turn, r = size * abs(turn);
  float near = max(0., max(m.x - r.x, max(m.y - r.y, m.z - r.z))), end = min(far, min(m.x + r.x, min(m.y + r.y, m.z + r.z)));
  return vec2(near, end - near);
}
const float touch = .02; // a ray that only grazes a box still gets past
float past(vec3 from, vec3 turn, vec3 middle, vec3 size, float far, float soft) {
  vec2 way = through(from, turn, middle, size, far);
  return 1. - smoothstep(touch, .15 + way.x * soft, way.y);
}
float reaches(vec3 at, vec3 toward, float far, float wide) {
  vec3 turn = 1. / (toward + vec3(1e-5));
  float soft = wide / far, left = past(at, turn, vec3(0., 74., 0.), vec3(4000., 1.2, ${half}), far, soft);
  if (left <= 0. || abs(at.x) > 160.) return left; // the road already keeps it all out, or this is far from the tower
  vec4 leg = legSteps[${steps.length - 1}];
  for (int i = ${steps.length - 2}; i >= 0; i--) if (at.y <= legSteps[i].y + .1) leg = legSteps[i];
  for (int side = -1; side < 2 && left > 0.; side += 2) {
    vec3 middle = vec3(0., 112., float(side) * ${half});
    // What misses the box around the whole leg misses all of its ribs.
    if (through(at, turn, middle, vec3(leg.z * .5, 112., leg.w * .5), far).y <= touch) continue;
    left *= ${ribs.map(([front, side]) => `past(at, turn, middle, vec3(leg.z * .5 - ${front.toFixed(2)}, 112., leg.w * .5 - ${side.toFixed(2)}), far, soft)`).join('\n      * ')};
  }
  // And what misses the box around the beams misses all of them.
  if (left > 0. && through(at, turn, vec3(0., ${((beams[0][0] + beams.at(-1)[1]) / 2).toFixed(2)}, 0.), vec3(${(Math.max(...beams.map(([, , thick]) => thick)) / 2).toFixed(2)}, ${((beams.at(-1)[1] - beams[0][0]) / 2).toFixed(2)}, ${half}), far).y > touch) for (int i = 0; i < ${beams.length} && left > 0.; i++) {
    vec4 beam = beamSteps[i];
    left *= past(at, turn, vec3(0., (beam.x + beam.y) * .5, 0.), vec3(beam.z, (beam.y - beam.x) * .5, ${half}), far, soft);
  }
  return left;
}`;
