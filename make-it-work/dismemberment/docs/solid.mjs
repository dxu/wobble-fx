import * as T from 'three';
import {heart} from './cracks.mjs';
import {damageCode, insideCode, marchCode, maxWounds} from './inside.mjs';
import {noiseCode} from './light.mjs';
import {draw} from './pass.mjs';
import {pieceCode} from './piece.mjs';

// What is left of him, or a piece that broke off, as a 3D picture: for every spot, how far it is to the closest solid thing.
// Rays that go into him read it instead of working out peel, segments, juice sacs and every wound again at each step.
//
// The picture is a cube, cut into slices from back to front, which lie next to each other in one flat texture.
const {min, max, floor, ceil, sqrt} = Math,
  V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);

export class Solid {
  // `uniforms`: what its shaders know about this piece. `low` and `span`: where the cube is, in his resting pose. `n`: how many spots wide.
  constructor(uniforms, {low, span, n}) {
    const across = ceil(sqrt(n)),
      target = new T.WebGLRenderTarget(n * across, n * ceil(n / across), {format: T.RGFormat, depthBuffer: false, generateMipmaps: false});
    Object.assign(this, {low, span, n, target, box: {from: {value: V()}, to: {value: V()}}, waiting: []}); // `waiting`: the parts that have to be drawn
    this.place = {value: new T.Vector4(...low, span)};
    this.grid = {value: new T.Vector2(n, across)};
    this.quads = new T.Mesh(
      new T.InstancedBufferGeometry(),
      new T.ShaderMaterial({
        glslVersion: T.GLSL3,
        depthTest: false,
        depthWrite: false,
        toneMapped: false,
        vertexShader,
        fragmentShader,
        uniforms: {...uniforms, solidMap: {value: null}, solidPlace: this.place, solidGrid: this.grid, boxFrom: this.box.from, boxTo: this.box.to},
      }),
    );
    this.quads.geometry.setAttribute('position', corners).setIndex([0, 1, 2, 0, 2, 3]);
    this.quads.frustumCulled = false;
    this.touch();
  }
  get ready() {
    return !this.waiting.length;
  }
  // The shaders of a piece read it from here on.
  wear(own) {
    own.solidMap.value = this.target.texture;
    own.solidPlace.value.copy(this.place.value);
    own.solidGrid.value.copy(this.grid.value);
  }
  // Something changed within `reach` of a resting point, or anywhere
  touch(at = null, reach = 0) {
    const {n, low, span} = this,
      spot = (v, k) => ((v - low.getComponent(k)) / span) * (n - 1),
      within = v => max(0, min(n, v));
    // When all of it keeps changing, such as while his peel comes off, every round is finished before the next one starts.
    if (!at) {
      if (this.round) this.again = true;
      else {
        this.round = true;
        this.waiting = [{from: [0, 0, 0], to: [n, n, n]}];
      }
      return;
    }
    const from = at.toArray().map((v, k) => within(floor(spot(v - reach, k)) - 1)),
      to = at.toArray().map((v, k) => within(ceil(spot(v + reach, k)) + 2));
    if (from.every((v, k) => v < to[k])) this.waiting.push({from, to});
  }
  // Draws what is waiting, the latest change first, but at most `budget` spots. Gives how much of that is left.
  draw(renderer, budget) {
    while (this.waiting.length && budget > 0) {
      const {from, to} = this.waiting.pop(),
        one = (to[0] - from[0]) * (to[1] - from[1]),
        slices = min(to[2] - from[2], max(1, floor(budget / one)));
      this.box.from.value.set(...from);
      this.box.to.value.set(to[0], to[1], from[2] + slices);
      this.quads.geometry.instanceCount = slices;
      draw(renderer, this.quads, this.target);
      budget -= one * slices;
      if (from[2] + slices < to[2]) this.waiting.push({from: [from[0], from[1], from[2] + slices], to});
    }
    if (this.ready) {
      this.round = false;
      if (this.again) {
        this.again = false;
        this.touch();
      }
    }
    return budget;
  }
  dispose() {
    this.target.dispose();
    this.quads.geometry.dispose();
    this.quads.material.dispose();
  }
}

// The picture of what still stands on his legs. It only changes where he does, so a hit draws just the part around it again.
export class Remains extends Solid {
  constructor(orange, n) {
    super({...orange.shared, ...orange.own}, {low: heart.clone().subScalar(0.33), span: 0.66, n});
    Object.assign(this, {orange, seen: null});
    this.wear(orange.own);
  }
  draw(renderer, budget) {
    this.#compare();
    return super.draw(renderer, budget);
  }
  // Compares him with how he was when this was last drawn.
  #compare() {
    const {shared, own} = this.orange,
      {wounds, woundWay, woundTo, woundCount} = shared;
    const state = [shared.lost, shared.peeled, shared.sunk, own.kept, own.facets, own.clean, own.beltRag]
      .map(({value}) => +value)
      .concat(own.beltAt.value.toArray(), own.beltWay.value.toArray(), [...own.facet.value.subarray(0, 4)]);
    const now = Array.from({length: woundCount.value}, (_, i) =>
        [wounds, woundWay, woundTo].flatMap(({value}) => [...value.subarray(4 * i, 4 * i + 4)]),
      ),
      {seen} = this;
    if (!seen || state.some((v, k) => v !== seen.state[k])) this.touch();
    else
      for (let i = 0; i < maxWounds; i++) {
        const a = seen.wounds[i],
          b = now[i];
        if ((!a && !b) || (a && b && a.every((v, k) => Math.abs(v - b[k]) < 1e-5))) continue;
        for (const w of [a, b])
          if (w) {
            const at = V(w[0], w[1], w[2]),
              end = V(w[8], w[9], w[10]),
              long = w[11] > 0.5 ? at.distanceTo(end) / 2 : 0;
            this.touch(long ? at.lerp(end, 0.5) : at, max(w[3] * 1.6, w[7] * 1.4) + 0.02 + long);
          }
      }
    this.seen = {state, wounds: now};
  }
}

const corners = new T.BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0]), 3);
const vertexShader = `uniform vec3 boxFrom, boxTo; uniform vec2 solidGrid; flat out float slice;
void main() {
  slice = boxFrom.z + float(gl_InstanceID);
  float n = solidGrid.x, across = solidGrid.y;
  vec2 at = mix(boxFrom.xy, boxTo.xy, position.xy) + n * vec2(mod(slice, across), floor(slice / across));
  gl_Position = vec4(at / (n * vec2(across, ceil(n / across))) * 2. - 1., 0., 1.);
}`;
const fragmentShader = `flat in float slice; out vec4 result; uniform vec2 solidGrid; uniform vec4 solidPlace; ${noiseCode} ${insideCode} ${damageCode} ${pieceCode} ${marchCode}
void main() {
  Flesh f;
  Hit h = solidAt(solidPlace.xyz + vec3(mod(gl_FragCoord.xy, solidGrid.x) - .5, slice) * solidPlace.w / (solidGrid.x - 1.), 0, f);
  result = vec4(h.d / .06 + .5, (f.depth + .01) / .064, 0., 1.);
}
`;

// Follows a ray into him, to the spot it hits and what is there. There are two ways.
//
// The exact one asks what is really there at every step. A material with MAPPED first reads the picture to get close, and `fine` is how many
// steps it then has left.
//
// With `fine` at 0, for slow devices, there is the simple one. It only feels its way along: on the picture, or where there is none, such as in
// his limbs, along a plain shape. Just the spot it hits gets a close look.
export const defineWalk = (mapped, fine) => (fine ? (mapped ? {MAPPED: 1, FINE: fine} : {FINE: 90}) : {SIMPLE: 1});
export const walkCode = `
uniform bool brisk, mapped; // whether this piece has a picture
uniform sampler2D solidMap; uniform vec4 solidPlace; uniform vec2 solidGrid;
// How far the closest solid thing is, and how deep x lies under his skin
vec2 nearSolid(vec3 x) {
  float n = solidGrid.x, across = solidGrid.y;
  vec2 size = n * vec2(across, ceil(n / across));
  vec3 u = clamp((x - solidPlace.xyz) * (n - 1.) / solidPlace.w, 0., n - 1.001);
  float k = floor(u.z);
  vec2 at = u.xy + .5;
  vec2 a = textureLod(solidMap, (at + n * vec2(mod(k, across), floor(k / across))) / size, 0.).rg, b = textureLod(solidMap, (at + n * vec2(mod(k + 1., across), floor((k + 1.) / across))) / size, 0.).rg;
  return (mix(a, b, u.z - k) - vec2(.5, .15625)) * vec2(.06, .064);
}
struct Found {
  Flesh f; Hit h;
  vec3 n, bent;      // how the surface faces, and the same with every sac a little rounder
  bool flat0, pale;  // whether a blade made it, and whether it is the inside of a broken twig
  float open, seen;  // how much of the sky and of the sun reach it
};
vec3 corner(int i) { return i == 0 ? vec3(1., -1., -1.) : i == 1 ? vec3(-1., -1., 1.) : i == 2 ? vec3(-1., 1., -1.) : vec3(1.); }
// Looks away from the surface and toward the sun, in turns, a little further each time. Gives where that is, and in \`s\` how far.
vec3 glance(int i, vec3 x, vec3 n, vec3 toLight, out float s) {
  float k = float(i / 2);
  s = i % 2 == 0 ? k * k * .0022 : k * .006;
  return i % 2 == 0 ? x + n * s : x + n * .001 + toLight * s;
}
void glanced(int i, float d, float s, inout Found o) {
  if (i % 2 == 0) o.open = min(o.open, .22 + max(0., d) / s); else o.seen = min(o.seen, .25 + max(0., d) / (s * .4));
}
// What kind of surface a ray has hit. False where his peel is, if its mesh already draws it there: \`drawn\` is 2 for the end of a limb.
bool judge(vec3 x, vec3 sum, int part, int drawn, inout Found o) {
  bool rough0 = roughNow >= .5, twig = part > 0 && (o.h.what == 3 || digitNow == 0 && o.f.twig < .0004 && o.f.depth > o.f.rind * 1.6);
  o.n = normalize(sum);
  o.flat0 = o.pale = false;
  for (int kind = 1; kind < 4; kind++) {
    if (kind == 1 ? drawn != 2 || o.h.what != 1 || o.f.depth >= .0009 : kind == 2 ? rough0 : !twig) continue;
    float off = cutAway(x, kind);
    if (kind == 1 && off < -.0022) return false;
    if (kind == 2) o.flat0 = abs(off) < .0150 * (part == 0 ? 1. : .5) + .0002;
    if (kind == 3) o.pale = abs(off) < .0016;
  }
  if (o.pale) o.h.what = 3;
  o.bent = o.h.what == 2 && !o.flat0 && o.f.segment > .0011 ? normalize(mix(o.n, normalize(x - o.f.middle), .45)) : o.n;
  return true;
}
// Walks from x along ray, and feels what is there. False when it comes out on the other side. \`drawn\`: 1 for a chip, and see above.
#ifdef SIMPLE
float deepNow = 0.; // how deep the last spot lay under his skin
// Smooth flesh under the peel, with the same holes and cuts
float plain(vec3 x, int part) {
  deepNow = depthAt(x);
  float rind = part == 0 ? .0225 : part == 3 || part == 6 || part == 9 || part == 12 ? .0060 : .0082, flesh = rind - deepNow, peel = -deepNow;
  if (woundCount > 0) {
    peel = max(peel, -tornPeel(x, ragged(x)));
    for (int i = 0; i < woundCount; i++) {
      vec3 r = offWound(i, x), w = woundWay[i].xyz;
      float a = dot(r, w);
      if (woundWay[i].w > 0.) flesh = max(flesh, woundWay[i].w * (.80 + .40 * n3(x * 30. + float(i))) - length(r - w * a * (a > 0. ? .42 : .9)));
    }
  }
  if (bare(x, part) > .5) peel = 1.;
  return max(min(flesh, peel), cutAway(x, 2) + sunk);
}
float away(vec3 x, int part) {
  if (!mapped) return plain(x, part);
  vec2 m = nearSolid(x);
  deepNow = m.y;
  return m.x;
}
bool walk(inout vec3 x, vec3 ray, float reach, int part, int drawn, vec3 toLight, out Found o) {
  float t = 0., d = 1., s, close = mapped ? .0004 : .0006, feeler = mapped ? .0050 : .0030;
  int steps = mapped ? 80 : 24, looks = mapped ? 5 : 2;
  vec3 x0 = x, sum = vec3(1e-9);
  o.open = o.seen = 1.;
  for (int i = 0; i < steps; i++) {
    d = away(x, part);
    if (d < close) break;
    t += mapped ? clamp(d * .8, .0010, .03) : clamp(d * .7, .0010, .014);
    if (t > reach || drawn == 0 && deepNow < -.004 && t > .004) return false;
    x = x0 + ray * t;
  }
  if (d >= (mapped ? close : 5. * close)) return false;
  o.f = fleshAt(x, part);
  o.h = Hit(d, part > 0 && o.f.twig < .0004 && o.f.depth > o.f.rind * 1.6 ? 3 : o.f.segment > -.0006 ? 2 : 1);
  if (drawn == 1 ? o.h.what == 1 && o.f.depth < .0007 : drawn == 2 && !mapped && o.f.depth < .0015) return false;
  if (mapped) roughNow = clean ? 0. : 1.;
  for (int i = 0; i < 4; i++) sum += corner(i) * away(x + corner(i) * feeler, part);
  if (!judge(x, sum, part, drawn, o)) return false;
  for (int i = 2; i < 2 * looks; i++) {
    vec3 q = glance(i, x, o.bent, toLight, s);
    glanced(i, away(q, part), s, o);
  }
  o.open = clamp(o.open, 0., 1.) * (mapped ? 1. : .75);
  o.seen = clamp(o.seen, 0., 1.) * (mapped ? 1. : .85);
  return true;
}
#else
const float FEELER = .0007;
// One loop asks solidAt for everything: on the way, four times around the spot, and then for each look around. That is a long function, and a
// shader holds a copy for every line that calls it. With three of them it took twice as long to build.
bool walk(inout vec3 x, vec3 ray, float reach, int part, int drawn, vec3 toLight, out Found o) {
  float t = 0., s;
  vec3 x0 = x, sum = vec3(1e-9);
  o.open = o.seen = 1.;
#ifdef MAPPED
  const int looks = 5;
#else
  int looks = facets > 0 && brisk ? 2 : 5; // small flying pieces get by with one look around instead of four
#endif
#ifdef MAPPED
  vec2 m;
  for (int i = 0; i < 80; i++) {
    m = nearSolid(x);
    if (m.x < .0004) break;
    t += clamp(m.x * .8, .0010, .03);
    if (t > reach || drawn == 0 && m.y < -.004 && t > .004) return false;
    x = x0 + ray * t;
  }
  if (m.x >= .0004) return false;
  t = max(0., t - .0025);
  x = x0 + ray * t;
#endif
  int at = 0;
  vec3 q = x;
  for (int i = 0; i < FINE + 12; i++) {
    Flesh f; Hit h = solidAt(q, part, f);
    if (at == 0) { // on the way
      o.f = f;
      o.h = h;
      if (h.d >= .0002) {
        t += clamp(h.d * .7, .0005, .014);
        if (t > reach) return false;
        x = x0 + ray * t;
        if (drawn == 0 && f.depth < -.004 && t > .004) return false;
#ifndef MAPPED
        if (i == FINE - 1 && h.d >= .001) return false;
#endif
        q = x;
        if (i < FINE - 1) continue;
      }
      if (drawn == 1 && h.what == 1 && f.depth < .0007) return false;
      q = x + corner(0) * FEELER;
    } else if (at < 5) { // around the spot
      sum += corner(at - 1) * h.d;
      q = x + corner(at) * FEELER;
      if (at == 4) {
        if (!judge(x, sum, part, drawn, o)) return false;
#ifdef MAPPED
        break;
#endif
        q = glance(2, x, o.bent, toLight, s);
      }
    } else {
      glanced(at - 3, h.d, s, o);
      if (at == 2 * looks + 2) break;
      q = glance(at - 2, x, o.bent, toLight, s);
    }
    at++;
  }
#ifdef MAPPED
  for (int i = 2; i < 2 * looks; i++) {
    vec3 q = glance(i, x, o.bent, toLight, s);
    glanced(i, nearSolid(q).x, s, o);
  }
#endif
  o.open = clamp(o.open, 0., 1.) * (looks == 2 ? .75 : 1.);
  o.seen = clamp(o.seen, 0., 1.) * (looks == 2 ? .85 : 1.);
  return true;
}
#endif`;
