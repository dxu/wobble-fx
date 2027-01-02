import * as T from 'three';
import {Mason} from './mason.mjs';
import {genSteel} from './steel.mjs';
import {buildTower, half, rail, top} from './tower.mjs';
import {Wires} from './wires.mjs';

// The Golden Gate Bridge, in metres. The spans, the width, the cables and the ropes have the sizes on
// goldengate.org. Everything is measured along the bridge from its north tower, on the left.
const span = 1280, side = 343, road = 75, deep = 7.6; // between the towers, beside them, the height of the road, and the truss under it
const ropeEvery = 15.24, lampEvery = 46, away = -1400; // the ropes, the lamps, and how far off it stands
const start = -side - 260, end = span + side + 260, long = end - start, middle = span / 2; // the road
const toWorld = new T.Matrix4().makeTranslation(-span / 2, 0, away);
const orange = [.42, .1, .058], asphalt = [.05, .05, .054], concrete = [.075, .072, .066];

// The main cables hang in a parabola between the towers and nearly straight beside them.
function cableAt(x) {
  if (x >= 0 && x <= span) return road + 4 + (top - road - 4) * (2 * x / span - 1) ** 2;
  const t = Math.min(1, (x < 0 ? -x : x - span) / side);
  return top + (road + 1 - top) * t - 10 * Math.sin(Math.PI * t);
}

export function genBridge(uniforms, dots) {
  const solid = new Mason(), wires = new Wires(), marks = new Wires();
  for (const part of [solid, wires, marks, dots]) part.place.copy(toWorld);
  buildRoad(solid, wires, marks, dots);
  for (const x of [0, span]) {
    buildTower(solid, wires, x);
    for (const z of [-half, half]) dots.add([x, 235.4, z], [44, 2.4, .8], 1.3, {blink: 3});
  }
  const own = {...uniforms, toBridge: {value: toWorld.clone().invert()}}, declare = genSteel({road, span, lampsFrom: start + 20, lampEvery}), group = new T.Group();
  group.add(solid.build(own, {declare, surface: 'steel(vPaint, normal, vOpen, vEdge)'}), wires.build(own, {declare, surface: `steel(vec3(${orange}) * vPaint, normal, 1., vec4(999.))`}), marks.build(own, {declare, surface: 'steel(vec3(vPaint), vec3(0., 1., 0.), 1., vec4(999.))'}));
  return group;
}

function buildRoad(solid, wires, marks, dots) {
  solid.box([middle, road - .5, 0], [long, 1, 2 * half - 1.4], asphalt);
  solid.box([middle, road + .4, 0], [long, .8, .45], concrete);
  for (const z of [-half, half]) {
    solid.box([middle, road + .12, z * .84], [long, .26, 3.9], concrete);
    // The truss under the road: a beam along its top and one along its bottom, posts and slanted beams between
    // them, and a plate wherever they meet.
    solid.box([middle, road - .5, z], [long, 1.5, 1], orange);
    solid.box([middle, road - deep, z], [long, 1.2, 1], orange);
    for (let x = start, i = 0; x < end; x += ropeEvery / 2, i++) {
      const [low, high] = [road - deep + .5, road - 1.2], next = x + ropeEvery / 2;
      solid.box([x, (low + high) / 2, z], [.55, high - low, .62], orange);
      solid.bar([x, i % 2 ? low : high, z], [next, i % 2 ? high : low, z], .7, .58, orange);
      const corner = i % 2 ? low + .35 : high - .35;
      for (const face of [-.44, .44]) solid.box([x, corner, z + face], [2.6, 1.5, .1], orange);
    }
    // The railing: rails, strong posts, and thin bars close together.
    solid.box([middle, road + 1.32, z * 1.03], [long, .16, .26], orange);
    solid.box([middle, road + .2, z * 1.03], [long, .14, .2], orange);
    for (let x = start, i = 0; x < end; x += ropeEvery / 24, i++) wires.line([x, road + .2, z * 1.03], [x, road + 1.3, z * 1.03], i % 6 ? .07 : .24, i % 6 ? .7 : .95);
    for (let x = -side; x < span + side; x += ropeEvery / 2) wires.line([x, cableAt(x), z], [x + ropeEvery / 2, cableAt(x + ropeEvery / 2), z], .92, 1);
    // Two ropes to hold on to run above it, for the people who walk up there.
    for (let x = -side; x < span + side; x += ropeEvery) for (const off of [-.5, .5]) {
      const [a, b] = [x, x + ropeEvery].map(at => cableAt(at) + 1.45);
      if (Math.min(Math.abs(x + ropeEvery / 2), Math.abs(x + ropeEvery / 2 - span)) > 10) wires.line([x, a, z + off], [x + ropeEvery, b, z + off], .05, .8);
      wires.line([x, a - 1, z + off], [x, a, z + off], .08, .8);
    }
    // A band around the cable holds the ropes.
    for (let x = -side + ropeEvery; x < span + side; x += ropeEvery) if (Math.min(Math.abs(x), Math.abs(x - span)) > 9) {
      wires.line([x - .8, cableAt(x - .8), z], [x + .8, cableAt(x + .8), z], 1.3, 1);
      for (const off of [-.55, .55]) wires.line([x + off, cableAt(x + off) - .72, z], [x + off, cableAt(x + off) + .72, z], .22, .7);
      for (const off of [-.35, .35]) wires.line([x + off, road, z], [x + off, cableAt(x) - .4, z], .1, .75);
    }
    for (let x = start + 20; x < end; x += lampEvery) {
      wires.line([x, road, z * .9], [x, road + 9, z * .9], .3, .8);
      dots.add([x, road + 9.4, z * .82], [34, 18, 5.4], .9);
    }
    for (const x of [span * .17, span * .85]) dots.add([x, cableAt(x) + 1.4, z], [26, 1.4, .5], 1);
    for (const lane of [3.2, 6.3]) for (let x = start; x < end; x += 12) marks.line([x, road + .05, Math.sign(z) * lane], [x + 3.6, road + .05, Math.sign(z) * lane], .15, .6);
  }
  for (let x = start; x < end; x += ropeEvery) {
    wires.line([x, road - deep, -half], [x + ropeEvery, road - deep, half], .5, .7);
    solid.box([x, road - 2.2, 0], [.5, 2.2, 2 * half - 1], orange);
  }
  // The walkways go around the legs of the towers.
  for (const x of [0, span]) for (const way of [-1, 1]) {
    const out = [[-19, 0], [-12, 7.6], [12, 7.6], [19, 0]], z = way * half * 1.03;
    for (let i = 1; i < out.length; i++) {
      const [[a, b], [c, d]] = [out[i - 1], out[i]], [p, q] = way > 0 ? [[a, b], [c, d]] : [[c, d], [a, b]];
      solid.quad([x + p[0], road - .7, z + way * p[1]], [x + q[0], road - .7, z + way * q[1]], [x + q[0], road + .2, z + way * q[1]], [x + p[0], road + .2, z + way * p[1]], orange);
      rail(wires, [x + a, road + .2, z + way * b], [x + c, road + .2, z + way * d], .8);
      solid.quad(...[[a, 0], [c, 0], [c, d], [a, b]].map(([u, v]) => [x + u, road + .2, z + way * v])[way > 0 ? 'toReversed' : 'slice'](), concrete);
      solid.quad(...[[a, 0], [c, 0], [c, d], [a, b]].map(([u, v]) => [x + u, road - .7, z + way * v])[way > 0 ? 'slice' : 'toReversed'](), orange);
    }
  }
  // On the city's side piers carry the road on to the land.
  for (let x = span + side + 40; x < end; x += 61) for (const z of [-9, 9]) solid.box([x, road / 2 - 5, z], [4, road - 9, 4], concrete, {top: .8});
  // Traffic: two white lights on each car that comes, two red ones on each that goes.
  for (let i = 0; i < 110; i++) {
    const south = i % 2, lane = (south ? 1 : -1) * (1.8 + 3.1 * (i % 3)), travel = {by: [south ? long : -long, 0, 0], speed: 18 + i * 7 % 5, start: (i * .61803) % 1};
    for (const side of [-.7, .7]) dots.add([south ? start : end, road + .8, lane + side], south ? [12, .7, .2] : [30, 27, 22], .3, {travel});
  }
}
