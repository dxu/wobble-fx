import * as T from 'three';
import {Random} from '../random.mjs';
import {air} from './air.mjs';
import {spots} from './spots.mjs';

// What's left of an old pier: rows of wooden posts that walk out into the bay, with open water between
// them. They're the nearest thing to the eye, so they show how far away everything else is.
const rows = [7, 11, 15, 19, 23, 27], first = 112, last = 290, step = 4;
const around = 18, rings = [0, .8, 1]; // how many sides a post has, and where its rings are, from the water to its top

// All the posts as copies of one. The shader bends each a little and works out its bark, cracks and rings.
export function genPilings(uniforms) {
  const random = new Random(23), places = [], looks = [];
  for (const side of [-1, 1]) for (const x of rows) for (let z = first; z < last; z += step) {
    // The sea has taken some, and more of them farther out.
    if (random.next() < .08 + .22 * (z - first) / (last - first)) continue;
    const short = random.next() < .16 ? .8 : 0;
    places.push(side * x + random.range(-.35, .35), -z + random.range(-.4, .4), random.range(-.06, .06), random.range(-.06, .06)); // where, and which way it leans
    looks.push(1.5 + .9 * random.next() - short, random.range(.19, .27), random.range(0, 100), random.range(.03, .16)); // height, thickness, a number that makes it one of a kind, how worn its top is
  }
  const corners = [], index = [];
  // Rings up the side, then two more that close the top.
  for (const [high, out] of [...rings.map(high => [high, 1]), [1, .55], [1, 0]]) for (let i = 0; i <= around; i++) corners.push(i / around, high, out);
  for (let j = 0; j <= rings.length; j++) for (let i = 0; i < around; i++) { const a = j * (around + 1) + i, b = a + around + 1; index.push(a, a + 1, b, b, a + 1, b + 1); }
  const geometry = Object.assign(new T.InstancedBufferGeometry(), {instanceCount: places.length / 4}).setIndex(index);
  geometry.setAttribute('position', new T.Float32BufferAttribute(corners, 3));
  geometry.setAttribute('place', new T.InstancedBufferAttribute(new Float32Array(places), 4));
  geometry.setAttribute('look', new T.InstancedBufferAttribute(new Float32Array(looks), 4));
  geometry.boundingSphere = new T.Sphere(new T.Vector3(0, 0, -(first + last) / 2), Math.hypot((last - first) / 2, rows.at(-1)) + 5);
  return new T.Mesh(geometry, new T.ShaderMaterial({uniforms, vertexShader: vertex, fragmentShader: fragment}));
}

const vertex = `
attribute vec4 place, look;
varying vec3 vWorld, vOut;
varying vec2 vBark; // meters around the post and up from the water
varying float vCap, vThick;
flat varying float vSeed;
void main() {
  float turn = position.x * 6.2831853, high = mix(-.7, look.x, position.y), dent = 1. + .05 * sin(turn * 2. + look.z) + .03 * sin(turn * 5. + look.z * 3.);
  // Worn at the top: one side lower than the other, and rounded off.
  high += (look.w * cos(turn + look.z) * position.z + .035 * (1. - position.z)) * step(.99, position.y);
  float thick = look.y * dent * (1.1 - .1 * position.y) * position.z;
  vOut = vec3(sin(turn), 0., cos(turn));
  vWorld = vec3(place.x + place.z * high, high, place.y + place.w * high) + vOut * thick;
  vBark = vec2(position.x * 6.2831853 * look.y, high);
  vCap = position.z;
  vThick = look.y;
  vSeed = look.z;
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.);
}`;

const fragment = `
varying vec3 vWorld, vOut;
varying vec2 vBark;
varying float vCap, vThick;
flat varying float vSeed;
uniform float time;
${air}
${spots}
// How far the wood stands out: long fibers, and cracks between them.
float wood(vec2 p) {
  p.x += .03 * spots(vec2(p.x * 3., p.y * 1.3) + vSeed);
  float fibers = spots(vec2(p.x * 46. + vSeed, p.y * 2.2)) * .6 + spots(vec2(p.x * 110. + vSeed, p.y * 5.)) * .4;
  float cracks = smoothstep(.62, .80, spots(vec2(p.x * 17. + vSeed * 2., p.y * .9)));
  return fibers * .5 - cracks * .9;
}
void main() {
  vec3 way = normalize(vWorld - cameraPosition), out_ = normalize(vOut), normal = out_;
  bool top = vCap < .985;
  float high = vBark.y, bump;
  if (top) {
    // Growth rings and a few splits that run out from the middle.
    float ring = sin(vCap * 34. + 3. * spots(out_.xz * 2. + vSeed)), split = smoothstep(.72, .86, spots(vec2(atan(out_.x, out_.z) * 2.2 + vSeed, vCap)));
    bump = ring * .12 - split;
    normal = normalize(vec3(0., 1., 0.) + out_ * (.25 + .15 * ring));
  } else {
    float e = max(.004, fwidth(vBark.x)), here = wood(vBark);
    bump = here;
    vec3 side = vec3(out_.z, 0., -out_.x);
    normal = normalize(out_ - side * (wood(vBark + vec2(e, 0.)) - here) * min(.55, .006 / e) - vec3(0., .25, 0.) * (wood(vBark + vec2(0., .05)) - here));
  }
  // Under the tide line it's black and slimy, and above it the salt has bleached it.
  float tide = .62 + .16 * spots(vec2(vBark.x * 9., vSeed)), wet = 1. - smoothstep(tide - .16, tide + .14, high);
  vec3 paint = mix(vec3(.21, .185, .16), vec3(.10, .078, .058), spots(vBark * vec2(5., 1.1) + vSeed)) * (.72 + .5 * bump);
  paint = mix(max(paint, .012), vec3(.018, .022, .014) * (1. + .6 * bump), wet);
  vec3 light = airAt(vec3(normal.x, .25, normal.z)) * 2.2 + lampsOn(vWorld, normal, .12) * 1.3;
  // Close to the water it's darker, and wet wood shines.
  vec3 color = paint * light * mix(.4, 1., smoothstep(-.05, .7, high));
  float edge = pow(1. - abs(dot(way, normal)), 3.);
  color += lampsMirrored(vWorld, reflect(way, normal), mix(10., 34., wet)) * mix(.05, .16, wet) * (.3 + edge) * (1. + bump);
  gl_FragColor = vec4(throughAir(color, cameraPosition, vWorld), 1.);
}`;
