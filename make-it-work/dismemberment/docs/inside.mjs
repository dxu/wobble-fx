// What is under the peel. Everything works in the resting pose, so it stays put however he moves.
//
// From the outside in: zest, white pith, then segments. Each segment is a bag of thin skin packed with
// juice sacs, long drops that point at the middle. Arms and legs are built the same way around a twig.
import * as T from 'three';
import {genDice} from './dice.mjs';

export const maxWounds = 24;

// A list of four numbers each, ready for the graphics chip. Every piece has several of these, and copying them together from
// separate vectors for every picture took longer than everything else.
export class Fours extends Float32Array {
  constructor(count) {
    super(4 * count);
  }
  static get [Symbol.species]() {
    return Float32Array;
  } // for a part of it
  put(i, a, b, c, d) {
    this[4 * i] = a;
    this[4 * i + 1] = b;
    this[4 * i + 2] = c;
    this[4 * i + 3] = d;
  }
  take(i, {x, y, z, w}) {
    this.put(i, x, y, z, w);
  }
}

// A 3D picture of packed cells: which way the nearest cell's middle lies, and how far the next cell is. Written out number by number, since
// it looks at three million of them while the page loads.
export function genCells(n = 48, across = 6) {
  const data = new Uint8Array(4 * n ** 3),
    middles = new Float32Array(3 * across ** 3),
    dice = genDice(7),
    {sqrt, floor, max, min} = Math,
    byte = v => max(0, min(255, (v / 2.4 + 0.5) * 255));
  for (let i = 0; i < middles.length; i++) middles[i] = 0.12 + 0.76 * dice();
  for (let z = 0, o = 0; z < n; z++)
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++, o += 4) {
        const px = ((x + 0.5) / n) * across,
          py = ((y + 0.5) / n) * across,
          pz = ((z + 0.5) / n) * across;
        let a = 81,
          b = 81,
          bx = 0,
          by = 0,
          bz = 0;
        for (let k = floor(pz) - 1, ends = k + 3; k < ends; k++)
          for (let j = floor(py) - 1, end = j + 3; j < end; j++)
            for (let i = floor(px) - 1, last = i + 3; i < last; i++) {
              const s = 3 * (((i + across) % across) + across * (((j + across) % across) + across * ((k + across) % across))),
                dx = i + middles[s] - px,
                dy = j + middles[s + 1] - py,
                dz = k + middles[s + 2] - pz,
                far = dx * dx + dy * dy + dz * dz;
              if (far < a) {
                b = a;
                a = far;
                bx = dx;
                by = dy;
                bz = dz;
              } else if (far < b) b = far;
            }
        data[o] = byte(bx);
        data[o + 1] = byte(by);
        data[o + 2] = byte(bz);
        data[o + 3] = min(255, (sqrt(b) - sqrt(a)) * 255);
      }
  const t = new T.Data3DTexture(data, n, n, n);
  t.format = T.RGBAFormat;
  t.wrapS = t.wrapT = t.wrapR = T.RepeatWrapping;
  t.minFilter = t.magFilter = T.LinearFilter;
  t.needsUpdate = true;
  return t;
}

// The parts of him that have an axis of their own: the ball, then each arm and leg.
export const limbNames = [
  'leftUpper',
  'leftFore',
  'leftHand',
  'leftThigh',
  'leftShin',
  'leftFoot',
  'rightUpper',
  'rightFore',
  'rightHand',
  'rightThigh',
  'rightShin',
  'rightFoot',
];
const twigs = {Upper: 0.0125, Fore: 0.011, Hand: 0.006, Thigh: 0.015, Shin: 0.0125, Foot: 0.007};
export function genInside(rig, depth, info) {
  const picture = new T.Data3DTexture(depth, ...info.size);
  picture.format = T.RedFormat;
  picture.minFilter = picture.magFilter = T.LinearFilter;
  picture.unpackAlignment = 1;
  picture.needsUpdate = true;
  const parts = limbNames.map(n => rig.bones[rig.id[n]]),
    way = parts.map(b => b.to.clone().sub(b.from).normalize());
  return {
    depthMap: {value: picture},
    depthLow: {value: new T.Vector3(...info.low)},
    depthSize: {value: new T.Vector3(...info.size.map(v => (v - 1) * info.step))},
    depthCount: {value: new T.Vector3(...info.size)},
    cells: {value: genCells()},
    axisAt: {value: new Float32Array([0, 0.6, 0, 0, ...parts.flatMap(b => [...b.from, twigs[b.name.replace(/left|right/, '')]])])},
    axisWay: {value: new Float32Array([0, 1, 0, ...way.flatMap(v => [...v])])},
  };
}
// Which axis each bone's flesh follows. 0 is the ball.
export const partOf = rig =>
  rig.bones.map(b => {
    for (let c = b; c; c = c.parent < 0 ? null : rig.bones[c.parent]) {
      const i = limbNames.indexOf(c.name);
      if (i >= 0) return i + 1;
    }
    return 0;
  });

export const insideCode = `precision highp sampler3D;
// the last number is how thick the twig is
uniform sampler3D depthMap, cells;
uniform vec3 depthLow, depthSize, depthCount, axisWay[13];
uniform vec4 axisAt[13];
// meters under the peel
float depthAt(vec3 x) {
  vec3 u = (x - depthLow) / depthSize;
  u = (u * (depthCount - 1.) + .5) / depthCount;
  return textureLod(depthMap, u, 0.).r * .064 - .010;
}
float softMin(float a, float b, float k) { float h = max(k - abs(a - b), 0.) / k; return min(a, b) - h * h * k * .25; } // by Inigo Quilez
struct Flesh {
  float depth;   // under the peel
  float round;   // under a smooth ball without brows and cheeks, which are only peel
  float segment; // how deep inside a segment, negative outside of it
  float edge;    // how far to the next juice sac
  float twig;    // distance to the twig, or to the white middle of the ball
  float id;      // a random number for each sac
  int slice;     // which segment
  vec3 middle;   // where this sac's middle is
  vec3 polar; float rind;
};
Flesh fleshAt(vec3 x, int part) {
  Flesh f;
  f.depth = depthAt(x);
  bool ball = part == 0;
  vec3 u = axisWay[part], q = x - axisAt[part].xyz;
  float h = dot(q, u);
  q -= u * h;
  float r = length(q) + 1e-5;
  vec3 side = normalize(cross(u, vec3(.12, .31, .94))), up = cross(side, u);
  float turn = atan(dot(q, side), dot(q, up)) / 6.2831853, count = ball ? 10. : 7.;
  turn += ball ? .017 * sin(turn * 18.849556 + 1.) + .009 * sin(turn * 31.415927 + 2.4 + h * 3.) + .006 * sin(h * 9.) : .02 * sin(turn * 18.849556 + 1.) + .03 * sin(h * 40.);
  float t = fract(turn + 1.) * count, id = floor(t), a = (t - id - .5) / count * 6.2831853;
  f.slice = int(id);
  float uneven = ball ? n3(x * 23.) - .5 : 0.;
  f.rind = ball ? .0225 + .0085 * uneven : part == 3 || part == 6 || part == 9 || part == 12 ? .0060 : .0082;
  float core = ball ? .015 + .012 * n3(x * 41. + 7.) : axisAt[part].w + .0012, wall = r * sin(3.14159 / count - abs(a)) - (ball ? .0007 + .0012 * smoothstep(.55, .9, n3(x * vec3(31., 12., 31.) + 3.)) : .0005);
  f.segment = softMin(softMin(wall, f.depth - f.rind, ball ? .026 : .010), r - core - .002, ball ? .012 : .004);
  f.twig = r - core;
  f.round = f.depth;
  if (ball) {
    f.round = (1. - length((x - axisAt[0].xyz) / vec3(.300, .282, .292))) * .285;
    f.segment = softMin(f.segment, f.round - f.rind * .55, .02);
  }
  float wide = ball ? .0165 : .0085, tall = ball ? .070 : .026, spread = ball ? .20 : .036;
  vec3 c = vec3(r / tall, a * spread / wide, h / wide * mix(1.25, .92, smoothstep(0., spread, r))) + id * vec3(.33, 2.4, 1.7);
  vec4 s = textureLod(cells, c / 6., 0.);
  vec3 off = (s.rgb - .5) * 2.4, m = c + off;
  f.edge = s.a * .5 * wide;
  f.id = fract(sin(dot(floor(m * 3.), vec3(12.99, 78.23, 37.72))) * 43758.5);
  float r2 = max(.004, r + off.x * tall), a2 = off.y * wide / spread, h2 = h + off.z * wide;
  vec3 d = q / r, e = cross(u, d);
  f.middle = axisAt[part].xyz + u * h2 + (d * cos(a2) + e * sin(a2)) * r2;
  f.polar = vec3(r, a, h);
  return f;
}`;

// ---- What shots and blades have taken away ------------------------------------------
// A wound is a ragged ball in the resting pose. Its peel tears first. The segments behind it give way to a
// second, smaller ball, and there every juice sac either stays whole or is gone.
export const genDamage = () => ({
  woundCount: {value: 0},
  wounds: {value: new Fours(maxWounds)},
  woundWay: {value: new Fours(maxWounds)},
  woundTo: {value: new Fours(maxWounds)}, // middle and peel radius; direction in and pulp radius
  woundAge: {value: new Float32Array(maxWounds)}, // seconds, for the juice that runs out
  lost: {value: 0}, // one bit for each segment that fell out
  peeled: {value: 0}, // how far the peel has come off, from the stem down, 0 to 1
});
// The ribbon starts and ends this far around from the stem (in radians), and winds this many times.
export const ribbon = {from: 0.3, to: 2.86, turns: 6.2};
export const damageCode = `
uniform int woundCount, lost; uniform vec4 wounds[${maxWounds}], woundWay[${maxWounds}], woundTo[${maxWounds}]; uniform float peeled;
// a slash runs from one point to another
vec3 offWound(int i, vec3 x) {
  vec3 a = wounds[i].xyz;
  if (woundTo[i].w < .5) return x - a;
  vec3 ab = woundTo[i].xyz - a;
  return x - a - ab * clamp(dot(x - a, ab) / dot(ab, ab), 0., 1.);
}
float ragged(vec3 x) { return n3(x * 17. + 3.) * .72 + n3(x * 52.) * .24 + n3(x * 170.) * .04; }
float tornPeel(vec3 x, float rag) { // negative where the peel is gone
  float m = 1.;
  for (int i = 0; i < woundCount; i++) {
    vec3 r = offWound(i, x), w = woundWay[i].xyz;
    float R = wounds[i].w, l2 = dot(r, r);
    if (l2 > R * R * 5. + .0009) { m = min(m, sqrt(l2) * .55); continue; }
    float a = dot(r, w);
    m = min(m, length(r - w * a * .45) - R * (.55 + .85 * rag));
  }
  return m;
}
// Whether the pulp at x is gone. A wound that is too far away for that, whatever its noise says, isn't asked for it.
bool tornPulp(vec3 x) {
  for (int i = 0; i < woundCount; i++) {
    float R = woundWay[i].w;
    if (R <= 0.) continue;
    vec3 r = offWound(i, x), w = woundWay[i].xyz;
    float a = dot(r, w), far = length(r - w * a * (a > 0. ? .42 : .9));
    if (far < R * 1.2 && far <= R * (.80 + .40 * n3(x * 30. + float(i)))) return true;
  }
  return false;
}
// Juice on the peel: runs that crawl down from every wound, and drops that landed around it.
// Gives how thick it is there, from 0 to 1.
uniform float woundAge[${maxWounds}];
float juiceOn(vec3 x) {
  float thick = 0.;
  for (int i = 0; i < woundCount; i++) {
    vec3 a = wounds[i].xyz; float R = wounds[i].w, far = distance(a, x); if (R < .012 || woundTo[i].w > .5) continue;
    if (far < R * 4.5 + .03) {
      vec3 q = x * 78. + float(i) * 3.7, c = floor(q), f = fract(q) - .5;
      float lucky = h13(c + 1.7), r = .10 + .30 * lucky * lucky;
      vec3 o = (vec3(h13(c + 5.1), h13(c + 9.3), h13(c + 2.9)) - .5) * (1. - 2.2 * r);
      if (h13(c + 7.7) < .46 * exp(-max(0., far - R) / (R * 1.3))) thick = max(thick, sqrt(max(0., 1. - dot(f - o, f - o) / (r * r))));
    }
    // Runs start at the edge of the hole. Each is a thin trail with a heavy drop at its end.
    float down = a.y - x.y; if (down < -R * .2 || down > .36) continue;
    float side = atan(a.z * x.x - a.x * x.z, dot(a.xz, x.xz)) * length(a.xz); if (abs(side) > R * 1.05) continue;
    side += .0050 * sin(down * 33. + float(i) * 2.) + .010 * (n3(vec3(down * 21., float(i), 4.)) - .5) + .004 * (n3(vec3(down * 70., float(i), 9.)) - .5);
    const float W = .021;
    float lane = side / W + float(i) * 7.31 + 40., id = floor(lane), u = h13(vec3(id, float(i), 1.)), v = h13(vec3(id, float(i), 5.));
    if (v < .34) continue;
    float age = woundAge[i], reach = R * .7 + (.015 + .25 * u * u) * (1. - exp(-age * (.30 + .8 * v))), near = (down - reach) / .0095, wide = (.0016 + .0019 * v) * mix(1.7, .8, clamp(down / reach, 0., 1.)) + (.0020 + .0022 * u) * exp(-near * near);
    vec2 e = vec2((fract(lane) - .5) * W - (h13(vec3(id, float(i), 8.)) - .5) * W * .5, max(0., down - reach)) / wide;
    thick = max(thick, sqrt(max(0., 1. - dot(e, e))) * smoothstep(0., .25, age) * (.55 + .45 * exp(-near * near)));
  }
  return thick;
}
// The peel comes off in one long ribbon that winds around him from the stem down, then along his arms and legs.
float bare(vec3 x, int part) {
  if (peeled <= 0.) return 0.; float tear = .010 * (n3(x * 45.) - .5) + .004 * (n3(x * 160.) - .5);
  if (part == 0) {
    vec3 q = x - axisAt[0].xyz;
    float down = (acos(clamp(q.y / length(q), -1., 1.)) - ${ribbon.from.toFixed(4)}) / ${(ribbon.to - ribbon.from).toFixed(4)} * ${ribbon.turns.toFixed(2)}, turn = fract(atan(q.x, q.z) / 6.2831853 + 1.), at = floor(down - turn + .5) + turn + (down - turn - floor(down - turn + .5)) * .0;
    return step(at + tear * 4., peeled * ${ribbon.turns.toFixed(2)});
  }
  float at = part > 0 && (part - 1) % 6 < 3 ? clamp((abs(x.x) - .24) / .56, 0., 1.) : clamp((.42 - x.y) / .42, 0., 1.);
  return step(at + tear, (peeled - 1.) * 1.1);
}`;

// ---- Following a ray through all that -------------------------------------------------
export const marchCode = `
uniform float sunk; // how far what fills a cut still lies below it, in meters
// His mouth is a hollow, the same as in model/shape.hpp. Negative inside.
float mouthAt(vec3 x) {
  float behind = smoothstep(.266, .215, x.z + .75 * x.x * x.x), W = mix(.112, .128, behind), H = mix(.0315, .052, behind), dy = x.y - (.624 - 1.25 * x.x * x.x + .13 * x.x);
  return max((length(vec2(x.x / W, dy / H)) - 1.) * H, .120 - x.z);
}
// A blade leaves no flat surface: every sac it opened bulges or caves in, some are torn out, and the walls between the segments stand up a little.
float relief(Flesh f, int part) {
  float big = part == 0 ? 1. : .5, bulge = clamp(f.edge / (.0070 * big), 0., 1.), dome = bulge * (2. - bulge), inside = smoothstep(.0002, .0040 * big, f.segment);
  return big * inside * (.0058 - dome * (f.id > .84 ? -.0080 : .0030 + .0078 * f.id)) - big * .0008 * (1. - inside);
}
struct Hit { float d; int what; }; // 1 peel and pith, 2 pulp, 3 twig or the white middle
Hit solidAt(vec3 x, int part, out Flesh f) {
  if (facets > 0) { float away = crack(x); if (away > .010) { f.depth = 1.; return Hit(away * .8, 1); } } // nothing of this piece is near
  f = fleshAt(x, part);
  float big = part == 0 ? 1. : .5, hole = woundCount > 0 ? tornPeel(x, ragged(x)) : 1., off = bare(x, part), thread = n3(x * vec3(150., 50., 150.));
  float outside = -mix(f.depth, min(f.depth, f.round + .003), off * smoothstep(.06, .14, x.z) * smoothstep(.60, .66, x.y)) + off * f.rind * (.80 + .42 * smoothstep(.42, .66, n3(x * 13.)) + .10 * n3(x * 60.)), pith = max(max(outside, f.segment), -hole);
  vec2 off2 = gone(x);
  // How far it is to the cuts: here for the peel, here for the pulp, in the middle of this sac if a rough cut could tear all of it out, and here
  // for the twig. All four go through the same lines, since a shader takes long to build when it has them four times.
  float cuts[4]; bool keep = !tornPulp(f.middle), rough2 = false;
  for (int q = 0; q < 4; q++) {
    if (q == 2) { if (off2.y > cuts[1]) { cuts[1] = off2.y; roughNow = 1.; } rough2 = roughNow > .5; if (!keep || !rough2) continue; }
    vec3 at = q == 2 ? f.middle : x;
    int kind = q == 0 ? 1 : q == 3 ? 3 : 2;
    float own = cutOff(at, kind), off = brokeOff(at, kind);
    if (q != 2) { cuts[q] = max(own + sunk, off); continue; }
    float m = max(own, off); if (crumbled) { float d = gone(at).y; if (d > m) roughNow = 1.; m = max(m, d); } keep = m < 0.;
  }
  // where only the peel broke off, some pith stays on the pulp
  pith = max(max(pith, cuts[0]), max(off2.y, min(off2.x, f.rind * (.80 + .35 * thread) - f.depth)));
  bool gone = part == 0 && (lost >> f.slice & 1) == 1;
  float inner = f.edge - .0003 * big, cut2 = cuts[1], pulp;
  pulp = gone ? max(f.segment, .0004) + .0004 : keep ? max(-f.segment, -min(inner, f.segment + .0012)) : max(max(f.edge, .0004) + .0013, -f.segment);
  if (keep && f.segment < -.0001) pulp = -f.segment;
  if (!rough2) pulp = max(pulp, cut2 + relief(f, part));
  if (shardCut.z > 1.5) pith = max(pith, f.rind - f.depth + .002);
  float twig = digitNow > 0 ? 1. : part == 0 ? max(f.twig + .003 * thread, outside + .01) : max(f.twig + .0010 * thread, f.rind * 1.7 - f.depth);
  twig = max(twig, max(cuts[3], off2.y));
  if (only == 1) { pith = max(pith, f.depth - f.rind * (1.05 + .5 * n3(x * 34.))); pulp = twig = 1.; }
  if (only == 2) pith = max(pith, f.rind * .9 - f.depth);
  if (part == 0 && x.z > .1) {
    float mouth = mouthAt(x);
    pith = max(pith, -mouth);
    pulp = max(pulp, -mouth);
    twig = max(twig, -mouth);
  }
  Hit h;
  h.d = pith;
  h.what = 1;
  if (pulp < h.d) h = Hit(pulp, 2);
  if (twig < h.d) h = Hit(twig, 3);
  return h;
}
float solid(vec3 x, int part) { Flesh f; return solidAt(x, part, f).d; }`;

// ---- The colors of all that ---------------------------------------------------------------
export const bumpCode = `
// Tilts a normal by a height, from how that height changes between neighboring pixels. After Morten S. Mikkelsen.
vec3 bumped(vec3 n, vec3 P, float height, float most) {
  vec3 dx = dFdx(P), dy = dFdy(P);
  float hx = dFdx(height), hy = dFdy(height), area = dot(dx, cross(dy, n));
  vec3 g = sign(area) * (hx * cross(dy, n) + hy * cross(n, dx)) / max(abs(area), 1e-10);
  return normalize(n - g * min(1., most / max(length(g), 1e-4)));
}
`;
export const fleshLook = `${bumpCode}
const vec3 ZEST = vec3(.90, .200, .006), PITH = vec3(.90, .765, .520), SACK = vec3(1.0, .330, .010), DEEP = vec3(.86, .165, .003), SKINNY = vec3(.96, .560, .200), BARK = vec3(.120, .064, .030), WOOD = vec3(.62, .43, .23);
struct Meat { vec3 color, soak; float rough, height, glow; };
Meat fleshColor(vec3 x, Flesh f, bool cutFlat, int part) {
  Meat m; float big = part == 0 ? 1. : .5, zest = part == 0 ? .0042 : .0022, thread = n3(x * vec3(260., 90., 260.)) * .6 + n3(x * 700.) * .4;
  float bulge = clamp(f.edge / (.0062 * big), 0., 1.), dome = sqrt(max(0., 1. - (1. - bulge) * (1. - bulge)));
  vec3 sack = mix(DEEP, SACK, smoothstep(.0, .75, bulge) * .55 + .45 * f.id);
  sack = mix(sack, vec3(1., .50, .040), .45 * smoothstep(.6, 1., f.id));
  if (f.segment > .0009 * big) { // juice sacs
    m.color = mix(sack, SKINNY, smoothstep(.0011 * big, .0001, f.edge) * (cutFlat ? .34 + .4 * n3(x * 60.) : .22));
    if (cutFlat) {
      float fiber = n3(vec3(f.polar.x * 26., f.polar.y * 230. * f.polar.x, f.polar.z * 230.));
      m.color *= .74 + .5 * fiber;
      m.color = mix(m.color, SKINNY, .30 * smoothstep(.72, .9, fiber));
    }
    m.soak = vec3(.75, .34, .06);
    m.rough = .13 + .10 * n3(x * 300.);
    m.height = (cutFlat ? .0010 : .0030) * big * dome;
    m.glow = .55;
  } else if (f.twig < .0004 && part > 0 && digitNow == 0 && f.depth > f.rind * 1.6) { // the twig
    float grain = n3(vec3(f.polar.y * 9., f.polar.z * 40., f.polar.y * 5.)) * .6 + n3(x * 900.) * .4;
    m.color = BARK * (.6 + .9 * grain);
    m.soak = vec3(.0);
    m.rough = .75;
    m.height = .0014 * grain;
    m.glow = 0.;
  // a segment's own thin skin, with the sacs showing through and white threads over it
  } else if (f.segment > -.0009 * big && f.depth > f.rind * .8) {
    float string = smoothstep(.90, .985, ridge(x * vec3(30., 17., 30.) + 1.3 * n3(x * 40.))) + .8 * smoothstep(.90, .98, ridge(x * vec3(64., 30., 64.) + 4. + n3(x * 80.))) * n3(x * 15.);
    string *= smoothstep(.25, .6, n3(x * 11. + 2.));
    float veil = .10 + .22 * n3(x * 45.) + .34 * (1. - bulge);
    m.color = mix(sack, SKINNY * (.75 + .4 * thread), clamp(veil, 0., 1.));
    m.color = mix(m.color, PITH, clamp(string, 0., 1.) * .85);
    m.soak = vec3(.62, .30, .09); m.rough = .22 + .3 * clamp(string, 0., 1.); m.height = (.0016 * dome + .0012 * string) * big; m.glow = .35;
  } else { // peel and pith
    // soaked in places
    float sponge = n3(x * 95.) * .6 + n3(x * 240.) * .4;
    m.color = PITH * (.80 + .22 * thread + .10 * sponge);
    m.color = mix(m.color, vec3(.84, .43, .13), .62 * smoothstep(f.rind * .55, f.rind * 1.10, f.depth + .006 * (sponge - .5)));
    m.color = mix(m.color, vec3(.95, .50, .10), .45 * smoothstep(.50, .78, n3(x * 19. + 5.)) * smoothstep(.30, .7, sponge));
    float gland = f.depth < zest * 1.6 ? smoothstep(.10, .34, texture(cells, x * 21.).a) : 0.;
    m.color = mix(ZEST * (.60 + .60 * gland), m.color, smoothstep(zest * .75, zest * 1.35, f.depth + .0012 * (thread - .5)));
    m.soak = vec3(.45, .28, .14); m.rough = .42; m.height = (.0007 * thread + .0014 * sponge) * big; m.glow = .18;
  }
  return m;
}
`;

// Lights a point inside him that `walk` found. Light also passes through the juice, so pulp glows where the flashlight hits it.
export const wetCode = `
uniform float layered;
vec3 lightFlesh(vec3 x, vec3 P, vec3 V, Found o, int part, float deep, mat3 turn) {
  Flesh f = o.f;
  // Without its layers, a hole has one color in it.
  vec3 facing = normalize(turn * o.n), crude = vec3(0.);
  if (layered < 1.) crude = vec3(.085, .016, .004) * (ambient(facing) * .8 + SUNLIGHT * .3183 * shadow(P, facing) * (.35 + .3 * max(0., dot(facing, SUN))));
  if (layered <= 0.) return crude;
  Meat m = fleshColor(x, f, o.flat0, part);
  if (o.pale) {
    float ring = .5 + .5 * sin(f.polar.x * 2600. + 3. * n3(x * 300.));
    m.color = WOOD * (.62 + .28 * ring + .25 * n3(x * 900.));
    m.rough = .7;
    m.glow = .1;
  }
  // a clean cut lies open to the sun, and light sinks into it instead of bouncing off
  if (o.h.what == 1 && !o.flat0) m.color *= .82;
  if (o.flat0 && o.h.what < 3) {
    m.color *= f.segment > .0009 ? vec3(.66, .41, .22) : vec3(.70, .62, .50);
    m.glow *= .60;
    m.rough *= f.segment > .0009 ? .75 : 1.;
  }
  if (o.h.what == 3 && part == 0) { m.color = PITH * .8; m.rough = .7; }
  vec3 N = normalize(turn * o.bent), dark = mix(vec3(1.), vec3(.74, .50, .34), smoothstep(.03, .18, deep));
  if (dot(N, V) < .03) N = normalize(N + V * (.03 - dot(N, V)));
  Skin s;
  s.color = m.color * dark;
  s.soak = m.soak;
  s.rough = m.rough;
  s.shine = o.seen * .8 + .2;
  s.open = (o.open * .7 + .3) * mix(1., .55, smoothstep(.0, .14, deep));
  vec3 c = lightUp(P, N, N, V, s) * mix(.55, 1., o.seen);
  float through = .22 + .78 * shadow(P + N * .02, N); // scattered light doesn't care about sharp shadows
  c += m.color * vec3(1., .75, .4) * m.glow * dark * SUNLIGHT * (through * mix(.35, 1., o.open) * .17 + .040); return mix(crude, c, layered);
}`;
