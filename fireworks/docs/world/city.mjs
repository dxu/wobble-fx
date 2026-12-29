import * as T from 'three';
import {air} from './air.mjs';
import {hilltop} from './hills.mjs';
import {Mason} from './mason.mjs';
import {Random, scramble} from '../random.mjs';
import {Wires} from './wires.mjs';

// San Francisco, to the right of the bridge and closer than it really is, so that you can see it. A building
// is a box and a few numbers, and its windows are drawn by the shader. `coast` is where its shore runs, from
// the bridge back into the bay, as [z, x]. To the left of that there is water.
const coast = [[-300, 1500], [-900, 1130], [-1400, 960], [-1900, 900], [-2500, 860], [-3100, 640], [-3700, 180], [-4300, -500], [-4800, -1500]];
const centers = [[1330, -2600, 210, 265], [1640, -2900, 240, 200], [1080, -3000, 180, 150], [2150, -2700, 380, 90], [700, -3600, 330, 70]]; // where the towers stand: place, reach, height
const block = 46, along = [.955, .296]; // how far the houses are turned

export function genCity(uniforms, dots) {
  const random = new Random(41), solid = new Mason(), wires = new Wires(), boxes = [];
  dots.place.identity();
  solid.loft(coast.toReversed().map(([z, x]) => [[x, 0, z], [x, 4, z], [9000, 4, z]]), [.05, .055, .045]);
  for (let row = 0; row < 78; row++) for (let i = -14; i < 92; i++) {
    const x = (i + .4 * (row % 2)) * block, z = -1000 - row * block, behind = x - coastAt(z);
    // The Presidio, where the bridge lands, is a park.
    const park = 1 - T.MathUtils.smoothstep(-z - .25 * (x - 1000), 1750, 2150);
    if (behind < 26 || behind > 2600 || random.next() < .06 + 1.2 * park + Math.max(0, behind - 900) / 2600) continue;
    let tall = 0;
    for (const [cx, cz, reach, height] of centers) tall = Math.max(tall, height * Math.exp(-((x - cx) ** 2 + (z - cz) ** 2) / (2 * reach * reach)));
    const height = 10 + 22 * random.next() ** 2 + tall * (.12 + 1.15 * random.next() ** 2.3);
    building(boxes, wires, dots, random, [x + random.range(-6, 6), z + random.range(-6, 6)], height);
  }
  // Sutro Tower: three legs that lean in and open again.
  const [sx, foot, sz] = hilltop, leg = (i, r, y) => [sx + Math.cos(i * 2.094) * r, foot + y, sz + Math.sin(i * 2.094) * r];
  for (let i = 0; i < 3; i++) {
    for (const [r1, y1, r2, y2] of [[26, 0, 12, 170], [12, 170, 17, 230], [17, 230, 17, 298]]) wires.line(leg(i, r1, y1), leg(i, r2, y2), 4, .3);
    for (const y of [100, 170, 232, 298]) dots.add(leg(i, y > 200 ? 17 : 14, y), [44, 2.4, .8], 3, {blink: 2.6 + i * .3});
  }
  // Lamps along the waterfront.
  for (let i = 1; i < coast.length; i++) {
    const [[az, ax], [bz, bx]] = [coast[i - 1], coast[i]], long = Math.hypot(bx - ax, bz - az);
    for (let d = 0; d < long; d += 26) dots.add([ax + (bx - ax) * d / long + 4, 10, az + (bz - az) * d / long], random.next() < .8 ? [13, 7.8, 3.4] : [9, 10, 11], 1.1);
  }
  const group = new T.Group();
  group.add(solid.build(uniforms), wires.build(uniforms), genBoxes(boxes, uniforms));
  return group;
}

function coastAt(z) {
  const i = Math.max(1, coast.findIndex(([north]) => north <= z)), [[az, ax], [bz, bx]] = [coast[i - 1], coast[i]];
  return ax + (bx - ax) * (z - az) / (bz - az);
}

function building(boxes, wires, dots, random, [x, z], height) {
  const wide = random.range(22, 40), deep = random.range(22, 38), seed = Math.floor(random.next() * 1e6), office = height > 60 && random.next() < .75;
  const look = {
    seed, bay: random.range(2.2, 4.4), floor: office ? 4 : 3.2,
    lit: office ? .10 + .55 * random.next() ** 1.6 : random.range(.12, .36), cool: office ? random.next() ** 1.5 : random.next() * .3, strong: .35 + 1.1 * random.next() ** 2, paint: random.range(.07, .30), glass: office ? random.range(.3, 1) : .1,
    crown: height > 95 && random.next() < .35 ? random.range(.25, .8) : 0,
  };
  const add = (y, h, scale, top = 1, crown = 0) => boxes.push({...look, at: [x, 4 + y, z], size: [wide * scale, h, deep * scale], top, crown});
  const kind = height > 110 ? random.next() : height > 60 ? random.next() * .7 : 0;
  if (kind < .4) add(0, height, 1, 1, look.crown);
  else if (kind < .88) {
    // Set back twice on the way up.
    const [a, b] = [random.range(.4, .62), random.range(.72, .88)];
    add(0, height * a, 1); add(height * a, height * (b - a), .8); add(height * b, height * (1 - b), .58, 1, look.crown);
  } else {
    add(0, height * .86, 1); add(height * .86, height * .14, .8, .08, look.crown);
  }
  const roof = kind >= .88 ? height : height + 4;
  if (kind < .88) boxes.push({...look, at: [x, 4 + height, z], size: [wide * .3, 5, deep * .34], top: 1, crown: 0, lit: 0});
  if (height > 105) {
    const mast = kind >= .88 || random.next() < .45 ? random.range(14, 42) : 5;
    wires.line([x, 4 + roof, z], [x, 4 + roof + mast, z], 1, .25);
    dots.add([x, 5 + roof + mast, z], [24, 1.3, .4], 1.5, {blink: random.range(2.4, 4)});
  }
}

// All the buildings as copies of one box.
function genBoxes(boxes, uniforms) {
  const box = new T.BoxGeometry(1, 1, 1).translate(0, .5, 0), geometry = Object.assign(new T.InstancedBufferGeometry(), {index: box.index, attributes: {...box.attributes}, instanceCount: boxes.length});
  const add = (name, size, values) => geometry.setAttribute(name, new T.InstancedBufferAttribute(new Float32Array(boxes.flatMap(values)), size));
  add('at', 3, ({at}) => at);
  add('size', 4, ({size, top}) => [...size, top]);
  add('look', 4, ({seed, bay, floor, lit}) => [seed, bay, floor, lit]);
  add('finish', 4, ({cool, paint, glass, crown}) => [cool, paint, glass, crown]);
  add('strong', 1, ({strong}) => [strong]);
  const mesh = new T.Mesh(geometry, new T.ShaderMaterial({uniforms, vertexShader: boxVertex, fragmentShader: boxFragment}));
  return Object.assign(mesh, {frustumCulled: false});
}

const boxVertex = `
attribute vec3 at;
attribute float strong;
attribute vec4 size, look, finish; // width, height, depth and how much the top narrows; see boxFragment for the others
varying vec3 vWorld, vNormal;
varying vec2 vFace; // metres along the wall and up from the street
varying float vTop; // metres below the top
flat varying vec4 vLook, vFinish;
flat varying float vWide, vStrong;
void main() {
  vStrong = strong;
  vec3 grown = position * size.xyz * vec3(mix(1., size.w, position.y), 1., mix(1., size.w, position.y));
  const vec2 street = vec2(${along});
  mat2 turn = mat2(street.x, street.y, -street.y, street.x);
  vec3 here = at + vec3(turn * grown.xz, grown.y).xzy;
  vWorld = here;
  vNormal = vec3(turn * normal.xz, normal.y).xzy;
  vWide = abs(normal.x) > .5 ? size.z : size.x;
  vFace = vec2((abs(normal.x) > .5 ? position.z : position.x) * vWide + vWide * .5, here.y - 4.);
  vTop = (1. - position.y) * size.y;
  vLook = look + vec4(dot(normal, vec3(1., 0., 2.)) * 7. + 21., 0., 0., 0.);
  vFinish = finish;
  gl_Position = projectionMatrix * viewMatrix * vec4(here, 1.);
}`;

const boxFragment = `
varying vec3 vWorld, vNormal;
varying vec2 vFace;
varying float vTop;
flat varying vec4 vLook;   // a number that makes each wall different, metres per window, metres per floor, the share of lit windows
flat varying vec4 vFinish; // how cool the light inside is, how light the paint is, how much is glass, how bright the crown is
flat varying float vWide, vStrong; // the width of the wall, and how bright its windows are
${air}
${scramble}
// How much of a pixel lies inside a stripe that repeats once per unit. This is a box filter, so
// windows never flicker however small they get.
float stripe(float x, float from, float to, float pixel) {
  float a = x - pixel * .5, b = x + pixel * .5, wide = to - from;
  float covered = (floor(b) * wide + clamp(fract(b) - from, 0., wide)) - (floor(a) * wide + clamp(fract(a) - from, 0., wide));
  return covered / pixel;
}
void main() {
  vec3 normal = normalize(vNormal), way = normalize(vWorld - cameraPosition);
  vec3 light = airAt(vec3(normal.x, .3, normal.z)) * 2.6 + lampsOn(vWorld, normal, 0.);
  // Street lamps light the lowest floors.
  light += vec3(1., .62, .32) * (.55 * exp(-vFace.y / 7.) + .05 * exp(-vFace.y / 40.));
  vec3 color = light * vFinish.y;
  if (normal.y < .5) {
    float bays = max(1., floor(vWide / vLook.y));
    vec2 p = vec2(vFace.x / vWide * bays, vFace.y / vLook.z), pixel = max(fwidth(p), vec2(1e-4));
    ivec2 cell = ivec2(floor(p));
    uint me = uint(vLook.x), floor_ = me * 64u + uint(cell.y), window = uint(cell.x) + uint(cell.y) * 128u;
    // Some floors are lit from end to end, and people in one flat have more than one window.
    float whole = step(chance(floor_, 5u), vLook.w * .42 * vFinish.z), one = step(chance(me, window / 2u + 9000u), vLook.w * .55) + step(chance(me, window), vLook.w * .45);
    float lit = min(1., whole * step(.12, chance(me, window + 77u)) + one), strength = .22 + 1.5 * pow(chance(me, window + 5000u), 2.4);
    float tone = mix(chance(me, window / 3u + 300u), vFinish.x, .72);
    vec3 warm = mix(vec3(1., .56, .22), mix(vec3(1., .76, .47), vec3(.72, .92, 1.), smoothstep(.62, 1., tone)), smoothstep(.10, .55, tone));
    float glass = stripe(p.x, .13, .87, pixel.x) * stripe(p.y, .24, .84, pixel.y);
    // Smaller than a pixel, all that's left of the windows is their average.
    float blurred = smoothstep(.55, 1.25, max(pixel.x, pixel.y));
    vec3 inside = mix(warm * lit * strength, mix(vec3(1., .66, .34), vec3(.9, .94, 1.), smoothstep(.5, 1., vFinish.x)) * vLook.w * .62, blurred) * glass;
    color += inside * vStrong * .95;
    // Dark panes mirror the bursts.
    float grazing = .06 + .94 * pow(1. - clamp(-dot(way, normal), 0., 1.), 5.);
    color += lampsMirrored(vWorld, reflect(way, normal), 90.) * (grazing + .08 * vFinish.z) * vFinish.z * (.35 + .65 * glass) * 3.2;
    color += vec3(.95, .80, .6) * vFinish.w * (1. - smoothstep(2.4, 3.4, vTop)) * smoothstep(.6, 1.2, vTop);
  }
  gl_FragColor = vec4(throughAir(color, cameraPosition, vWorld), 1.);
}`;
