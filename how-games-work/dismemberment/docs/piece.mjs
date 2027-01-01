// He comes apart into pieces. Every piece draws the same resting body and hides what isn't its own, so
// a cut always fits: what one piece lost is exactly what the other one kept.
//
// So there are two kinds of shader inputs everywhere: `shared` is the same for all of him, and `own` says which piece this is.
import * as T from 'three';
import {Fours} from './inside.mjs';

export const maxFacets = 14; // sides of one piece after he bursts
const fours = n => ({value: new Fours(n)});
// Cuts 1 to 4 go through his left arm, right arm, left leg and right leg, 5 to 12 through his fingers.
export const genPieceUniforms = () => ({
  cutAt: fours(13),
  cutWay: fours(13),
  cutRag: {value: new Float32Array(13)}, // a point; which way the lost end lies, and 1 when there is a cut; 0 for a clean blade, 1 for a rough break
  root: {value: 0},
  rootAt: {value: new T.Vector4(0, 0, 0, 0)},
  rootWay: {value: new T.Vector4(0, 0, 0, 0)},
  rootRag: {value: 0}, // for a loose piece: the cut it hangs from
  kept: {value: 0},
  beltAt: {value: new T.Vector4(0, 0, 0, 0)},
  beltWay: {value: new T.Vector4(0, 1, 0, 0)},
  beltRag: {value: 0}, // 1 keeps the top of the ball, -1 the bottom
  shardAt: {value: new T.Vector4(0, 0, 0, 0)},
  shardWay: {value: new T.Vector4(0, 0, 0, 0)},
  shardCut: {value: new T.Vector4(0, 0, 0, 0)}, // for a chip: the wound it came from, and which slice of it
  facets: {value: 0},
  facet: fours(maxFacets),
  only: {value: 0}, // for a piece that broke off: its flat sides, and 1 when it is only peel or 2 when it is only pulp
  clean: {value: false}, // whether those sides are flat, because a blade made them
  seam: fours(4),
  seamOn: {value: new T.Vector4(0, 0, 0, 0)}, // cuts that a blade made while everything still holds together: planes, and which of them there are
  solidMap: {value: null},
  solidPlace: {value: new T.Vector4()},
  solidGrid: {value: new T.Vector2()}, // a 3D picture of it, see solid.mjs
  crumbled: {value: false},
  goneMap: {value: null},
  goneAt: {value: new T.Vector4(0, 0, 0, 1)}, // for what is left of him: a 3D picture of what broke off, its low corner, and how wide it is
});
export function copyPiece(from, to) {
  for (const k of ['cutAt', 'cutWay', 'cutRag']) to[k].value.set(from[k].value);
  for (const k of ['beltAt', 'beltWay', 'rootAt', 'rootWay']) to[k].value.copy(from[k].value);
  for (const k of ['kept', 'beltRag', 'root', 'rootRag']) to[k].value = from[k].value;
  return to;
}
// A part of him that comes loose without the arms and legs that are still on him
export function withoutLimbs(own) {
  for (let k = 1; k < 5; k++)
    if (own.cutWay.value[4 * k + 3] < 0.5) {
      own.cutAt.value.put(k, 0, 9, 0, 0);
      own.cutWay.value.put(k, 0, -1, 0, 1);
    }
  return own;
}

export const pieceCode = `
uniform vec4 cutAt[13], cutWay[13], rootAt, rootWay, beltAt, beltWay, shardAt, shardWay, shardCut;
uniform vec4 facet[${maxFacets}];
uniform float cutRag[13], rootRag, beltRag, kept;
uniform int root, facets, only;
uniform bool crumbled, clean;
uniform highp sampler3D goneMap;
uniform vec4 goneAt;
int limbNow = 0, digitNow = 0; float roughNow = 0.; // where the point being asked about belongs, and how rough the closest cut is
// How far a break strays from a flat cut: kind 1 peel and pith, 2 pulp, 3 twig, which splinters
float stray(vec3 x, vec3 a, int kind) {
  vec3 q = x - a * dot(x, a);
  return kind == 3 ? .004 + .022 * n3(q * 380.) * n3(q * 90. + 5.) : kind == 1 ? (n3(q * 38.) - .5) * .022 + (n3(q * 110.) - .5) * .005 : (n3(q * 42. + 9.) - .5) * .020;
}
float past(vec3 x, vec4 at, vec4 way, float rag, int kind) {
  roughNow = rag;
  float d = dot(x - at.xyz, way.xyz);
  return rag <= 0. || abs(d) > .05 ? d : d - rag * stray(x, way.xyz, kind);
}
float ownRagged(vec3 x) { return n3(x * 17. + 3.) * .72 + n3(x * 52.) * .24 + n3(x * 170.) * .04; }
// Bends space a little, the same for both sides of a crack, so that torn pieces still fit.
vec3 bent(vec3 x) {
  vec3 a = x * 13., b = x * 47.;
  return x + .034 * (vec3(n3(a + 2.), n3(a + 6.), n3(a + 11.)) - .5) + .010 * (vec3(n3(b + 1.), n3(b + 5.), n3(b + 8.)) - .5);
}
// How far x is outside the cracks around this piece. The last answer is kept, since the same point is asked about for peel, pulp and twig.
vec3 crackAt = vec3(1e9); float crackIs = 0.;
float crack(vec3 x) {
  if (x != crackAt) {
    crackAt = x;
    vec3 q = clean ? x : bent(x);
    crackIs = -1.;
    for (int i = 0; i < facets; i++) crackIs = max(crackIs, dot(q, facet[i].xyz) - facet[i].w);
  }
  return crackIs;
}
// How deep x lies in what broke off him, in meters: first for peel, then for pulp. Negative where he is still whole.
vec2 gone(vec3 x) {
  if (!crumbled || limbNow > 0 && cutWay[limbNow].w < .5) return vec2(-.04); // an arm that is still on goes as a whole
  float n = float(textureSize(goneMap, 0).x); vec2 d = (textureLod(goneMap, ((x - goneAt.xyz) / goneAt.w * (n - 1.) + .5) / n, 0.).rg - .502) * .08;
  return max(d.x, d.y) < -.012 ? d : d + .010 * (n3(x * 47. + 1.) - .5);
}
// How far x is past the cuts through his limbs and his belly. Positive outside.
float cutOff(vec3 x, int kind) {
  float m = -1.;
  if (root > 0) { if (root < 5 ? limbNow != root : digitNow != root - 4) return 1.; m = max(m, -past(x, rootAt, rootWay, rootRag, kind)); }
  if (limbNow > 0 && cutWay[limbNow].w > .5) m = max(m, past(x, cutAt[limbNow], cutWay[limbNow], cutRag[limbNow], kind));
  if (digitNow > 0 && cutWay[4 + digitNow].w > .5) m = max(m, past(x, cutAt[4 + digitNow], cutWay[4 + digitNow], cutRag[4 + digitNow], kind));
  if (kept != 0.) {
    if (limbNow > 0) { if ((limbNow > 2) == (kept > 0.)) return 1.; } else m = max(m, -kept * past(x, beltAt, beltWay, beltRag, kind));
  }
  return m;
}
// How far x is outside of a loose piece, past the sides it broke off along
float brokeOff(vec3 x, int kind) {
  float m = -1.;
  if (facets > 0) { m = crack(x) + (clean || kind == 1 ? 0. : .003); roughNow = clean ? 0. : 1.; }
  if (shardCut.z > .5) {
    vec3 r = x - shardAt.xyz, w = shardWay.xyz, e = normalize(cross(w, vec3(.31, .82, .47))), g = cross(w, e);
    float a = dot(r, w);
    vec3 q = r - w * a;
    float turn = atan(dot(q, g), dot(q, e)) - shardCut.x;
    turn = abs(turn - 6.2831853 * floor(turn / 6.2831853 + .5)) - shardCut.y;
    m = max(m, turn * min(length(q), .05) + .010 * (n3(x * 60. + 7.) - .5));
    if (kind == 1) m = max(m, length(r - w * a * .45) - shardAt.w * (.55 + .85 * ownRagged(x)));
    else if (shardWay.w > 0.) m = max(m, length(r - w * a * (a > 0. ? .42 : .9)) - shardWay.w * (.80 + .40 * n3(x * 30. + shardCut.w)));
    else return 1.;
  }
  return m;
}
float severed(vec3 x, int kind) { return max(cutOff(x, kind), brokeOff(x, kind)); }
// Positive wherever nothing of this piece is left
float cutAway(vec3 x, int kind) {
  float m = severed(x, kind); if (!crumbled) return m;
  vec2 g = gone(x); float d = kind == 1 ? g.x : g.y; if (d > m) roughNow = 1.; return max(m, d);
}`;
