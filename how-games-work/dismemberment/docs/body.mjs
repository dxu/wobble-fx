// His peel: one mesh, bent by the bones. The painted sheets give its color and the way every pore tilts the light.
import * as T from 'three';
import {boneCode} from './rig.mjs';
import {noiseCode, lightCode} from './light.mjs';
import {insideCode, damageCode, marchCode, fleshLook, wetCode} from './inside.mjs';
import {castShade} from './parts.mjs';
import {pieceCode} from './piece.mjs';
import {defineWalk, walkCode} from './solid.mjs';

export function readMesh(corners, index) {
  const g = new T.BufferGeometry(),
    f = new T.InterleavedBuffer(new Float32Array(corners), 12),
    b = new T.InterleavedBuffer(new Uint8Array(corners), 48);
  g.setAttribute('position', new T.InterleavedBufferAttribute(f, 3, 0));
  g.setAttribute('normal', new T.InterleavedBufferAttribute(f, 3, 3));
  g.setAttribute('uv', new T.InterleavedBufferAttribute(f, 2, 6));
  g.setAttribute('along', new T.InterleavedBufferAttribute(f, 1, 10));
  g.setAttribute('bone', new T.InterleavedBufferAttribute(b, 4, 32));
  g.setAttribute('weight', new T.InterleavedBufferAttribute(b, 4, 36, true));
  g.setAttribute('limb', new T.InterleavedBufferAttribute(b, 2, 44));
  g.setIndex(new T.BufferAttribute(new Uint16Array(index), 1));
  return g;
}
const posedVertex = `${boneCode}
uniform float partIs[50], kept;
uniform int topBone;
uniform vec4 beltAt, beltWay;
in float along;
in vec2 limb;
out vec3 P, X, N, N0, T0, T1, T2;
out vec2 at;
flat out int part, limbIs, digitIs;
out float hurt;
uniform int woundCount;
uniform vec4 wounds[24], woundTo[24];
void main() {
  // below 0 near a wound, the only place where the pixels have to look closer
  hurt = 1.;
  for (int i = 0; i < woundCount; i++) {
    vec3 a = wounds[i].xyz, ab = woundTo[i].w > .5 ? woundTo[i].xyz - a : vec3(0.);
    hurt = min(hurt, length(position - a - ab * clamp(dot(position - a, ab) / max(dot(ab, ab), 1e-9), 0., 1.)) - wounds[i].w * 1.5 - .045);
  }
 
  // Along a cut through his belly, the peel stays with what's inside it.
  mat4 m = posed();
  if (kept != 0. && limb.x < .5) {
    float own = max(1. - beltAt.w, smoothstep(.004, .110, abs(dot(position - beltAt.xyz, beltWay.xyz))));
    m = m * own + boneNow(float(topBone)) * (1. - own);
  }
  X = position;
  N0 = normal;
  at = uv;
  part = int(partIs[int(bone.x + .5)] + .5);
  limbIs = int(limb.x + .5);
  digitIs = int(limb.y + .5);
  vec4 p = m * vec4(position, 1.);
  P = p.xyz;
  N = mat3(m) * normal;
  T0 = m[0].xyz;
  T1 = m[1].xyz;
  T2 = m[2].xyz;
  gl_Position = projectionMatrix * viewMatrix * p;
}`;
const inputs = 'in vec3 P, X, N, N0, T0, T1, T2; in vec2 at; flat in int part, limbIs, digitIs; in float hurt; out vec4 result;';
const holes = `${damageCode} ${pieceCode} // Whether the peel is gone here, for whatever reason. \`cut\` and \`hole\`: how far it is past a cut, and from the rim of a hole
bool torn(out float cut, out float hole) {
  limbNow = limbIs;
  digitNow = digitIs;
  cut = cutAway(X, 1);
  hole = hurt < 0. ? tornPeel(X, ragged(X)) : 1.;
  return cut > 0. || hole < 0. || bare(X, part) > .5;
}
bool torn() { float cut, hole; return torn(cut, hole); }
// Juice that spills over the rim of his lower half and runs down its outside
float spilled(vec3 x) {
  float down = -dot(x - beltAt.xyz, beltWay.xyz); if (kept > -.5 || down < 0. || down > .24) return 0.;
  // 84 lanes all the way around
  float side = atan(x.x, x.z) * .27 + .0060 * sin(down * 37.) + .012 * (n3(vec3(down * 19., x.xz * 6.)) - .5);
  const float W = .0202;
  float lane = side / W + 42., id = floor(lane), u = h13(vec3(id, 3., 1.)), v = h13(vec3(id, 3., 5.)); if (v < .52) return 0.;
  float reach = .006 + (.03 + .20 * u * u) * (1. - exp(-max(0., beltWay.w - .15) * (.35 + .9 * v))), near = (down - reach) / .0100, wide = (.0018 + .0024 * v) * mix(1.8, .8, clamp(down / reach, 0., 1.)) + (.0020 + .0026 * u) * exp(-near * near);
  vec2 e = vec2((fract(lane) - .5) * W - (h13(vec3(id, 3., 8.)) - .5) * W * .45, max(0., down - reach)) / wide;
  return sqrt(max(0., 1. - dot(e, e))) * smoothstep(.1, .4, beltWay.w) * (.55 + .45 * exp(-near * near));
}`;

// The peel of one piece. `sheets` are the painted pictures, `own` says which piece this is.
// `mapped`: whether it has a picture of what is solid, see solid.mjs. That is only for the ball, so then `deep` has two materials: one for the ball, one for the limbs.
export function genPeel(geometry, shared, sheets, own, mapped = false) {
  const uniforms = {...shared, ...own, colorSheet: {value: sheets.color}, formSheet: {value: sheets.form}, moreSheet: {value: sheets.more}},
    make = (fragmentShader, side = T.FrontSide, more = {}) =>
      new T.ShaderMaterial({glslVersion: T.GLSL3, side, uniforms, vertexShader: posedVertex, fragmentShader, ...more}),
    walking = mapped => ({defines: defineWalk(mapped, shared.fine.value), uniforms: {...uniforms, mapped: {value: mapped}}});
  const mesh = new T.Mesh(
    geometry,
    make(`${inputs} uniform sampler2D colorSheet, formSheet, moreSheet; uniform float drips; uniform vec4 seam[4], seamOn; uniform highp sampler2D seedMap; uniform float crackShow; ${noiseCode} ${lightCode} ${insideCode} ${holes} ${fleshLook}
    // How far X is from the closest crack: halfway between the two closest middles
    float crackNear() {
      vec3 q = bent(X), a0 = vec3(0.), b0 = vec3(0.);
      float a = 9., b = 9.;
      int n = textureSize(seedMap, 0).x;
      for (int i = 0; i < n; i++) {
        vec3 s = texelFetch(seedMap, ivec2(i, 0), 0).xyz, d = q - s;
        float l = dot(d, d);
        if (l < a) { b = a; b0 = a0; a = l; a0 = s; } else if (l < b) { b = l; b0 = s; }
      }
      return (b - a) / (2. * distance(a0, b0));
    }
    // What is asked for in several places is worked out once, before them: a shader holds a copy of a function for every line that calls it.
    void main() {
      float cut, hole;
      if (torn(cut, hole)) discard;
      mat3 turn = mat3(T0, T1, T2);
      vec3 V = normalize(cameraPosition - P), round = normalize(N), more = texture(moreSheet, at).rgb, tilt = (texture(formSheet, at).rgb * 2. - 1.004) * 1.4, n;
      float under = more.b;
      Flesh f;
      Meat m;
      Skin s;
      if (under > .02) { // the edge of the peel, in his mouth and along the seams
        f = fleshAt(X, part);
        m = fleshColor(X, f, false, part);
      }
      bool mouth = under > .55 && f.depth > .012;
      if (mouth) { // the inside of his mouth is pulp
        n = bumped(round, P, m.height * 1.5, 1.3);
        m.color *= mix(vec3(1.), vec3(.95, .42, .55), smoothstep(.010, .035, f.depth));
        s.color = m.color;
        s.soak = m.soak;
        s.rough = m.rough;
        s.shine = more.r * more.r;
        s.open = more.r * .8 + .1;
      } else {
      n = normalize(turn * (normalize(N0) + tilt));
      s.color = texture(colorSheet, at).rgb;
      s.soak = vec3(.36, .13, .03);
      s.rough = more.g;
      s.shine = 1.;
      s.open = more.r * nook(P, round);
      if (under > .02) {
        vec3 b = bumped(round, P, m.height, 1.2);
        s.color = mix(s.color, m.color * mix(1., .55, smoothstep(.02, .10, f.depth)), under);
        n = normalize(mix(n, b, under));
        s.soak = mix(s.soak, m.soak, under);
        s.rough = mix(s.rough, m.rough, under);
      }
      // juice around a hole
      float wet = 0.;
      if (hurt < 0.) wet = smoothstep(.030, .002, hole);
      wet = max(wet, smoothstep(-.022, -.001, cut) * step(.5, max(cutWay[max(limbNow, 0)].w * float(limbNow > 0), max(abs(kept), float(root)))));
      if (crumbled) wet = max(wet, smoothstep(-.020, -.001, gone(X).x));
      s.color *= mix(vec3(1.), vec3(.72, .50, .40), wet);
      s.rough = mix(s.rough, .16, wet);
      float juice = woundCount > 0 && part == 0 ? juiceOn(X) : 0.;
      if (part == 0 && kept < -.5) juice = max(juice, spilled(X));
      juice *= drips;
      if (juice > 0.) {
        float cover = smoothstep(.05, .45, juice);
        s.color = mix(s.color, mix(s.color * vec3(.95, .62, .2), vec3(.95, .245, .004), .60), cover);
        n = normalize(mix(n, bumped(round, P, .0034 * juice, 2.4), cover));
        s.rough = mix(s.rough, .055, cover);
        s.shine = 1. + .7 * cover;
        s.soak = mix(s.soak, vec3(.5, .16, .02), cover);
      }
      // Where a blade went through, and nothing has moved yet: a thin wet line
      for (int i = 0; i < 4; i++) if (seamOn[i] > 0. && limbNow == 0 && (i < 3 || seamOn.x <= 0. || dot(X, seam[0].xyz) > seam[0].w)) {
        float off = abs(dot(X, seam[i].xyz) - seam[i].w) + .0016 * (n3(X * 130. + float(i)) - .5), line = smoothstep(.0040, .0014, off);
        s.color = mix(s.color * mix(vec3(1.), vec3(.86, .62, .45), smoothstep(.016, .004, off)), vec3(.42, .045, .003), line);
        s.rough = mix(s.rough, .10, smoothstep(.012, .004, off));
        s.open *= 1. - .6 * line;
      }
      }
      if (dot(n, V) < .02) n = normalize(n + V * (.02 - dot(n, V)));
      result = vec4(lightUp(P, n, round, V, s), 1.);
      if (mouth) result.rgb += m.color * vec3(1., .7, .35) * m.glow * SUNLIGHT * (.10 + .25 * sunNow) * (.35 + .65 * more.r) * .42;
      else if (crackShow > 0. && limbNow == 0 && distance(P, pulse.xyz) < pulse.w) {
        float e = crackNear();
        result.rgb = mix(result.rgb, vec3(.08, 1.35, .62), crackShow * min(1., smoothstep(.0042, .0012, e) + .30 * exp(-e * 190.)));
      }
    }`),
  );
  mesh.frustumCulled = false;
  castShade(mesh, make(`${inputs} ${noiseCode} ${insideCode} ${holes} void main() { if (torn()) discard; result = vec4(1.); }`, T.DoubleSide));
  // The same peel once more, only where it has a hole: from there a ray goes on into him.
  const look = `${inputs} uniform mat4 whole; ${noiseCode} ${lightCode} ${insideCode} ${holes} ${marchCode} ${walkCode} ${fleshLook} ${wetCode}
    void main() {
      limbNow = limbIs;
      digitNow = digitIs;
      if (severed(X, 1) > .001 || !(hurt < 0. && tornPeel(X, ragged(X)) < .002 || bare(X, part) > .49 || gone(X).x > -.002)) discard;
      mat3 turn = mat3(T0, T1, T2);
      vec3 V = normalize(cameraPosition - P), x = X, ray = normalize(inverse(turn) * -V);
      Found o;
      if (!walk(x, ray, .62, part, 0, normalize(transpose(turn) * SUN), o)) discard;
      vec3 Q = P + turn * (x - X), c = lightFlesh(x, Q, V, o, part, length(x - X), turn);
      result = vec4(c, 1.);
      vec4 clip = whole * vec4(Q, 1.);
      gl_FragDepth = clip.z / clip.w * .5 + .5;
    }`,
    deep = new T.Mesh(
      geometry,
      mapped ? [make(look, T.FrontSide, walking(true)), make(look, T.FrontSide, walking(false))] : make(look, T.FrontSide, walking(false)),
    );
  deep.frustumCulled = false;
  deep.visible = false;
  // The back of the peel, which only shows when nothing fills him in
  const hollow = new T.Mesh(
    geometry,
    make(
      `${inputs} ${noiseCode} ${lightCode} ${insideCode} ${holes} void main() { if (torn()) discard; vec3 n = -normalize(N); result = vec4(vec3(.12, .024, .004) * (ambient(n) * nook(P, n) + SUNLIGHT * .3183 * shadow(P, n) * max(0., dot(n, SUN))), 1.); }`,
      T.BackSide,
    ),
  );
  Object.assign(hollow, {frustumCulled: false, visible: false});
  return {mesh, deep, hollow};
}

// Only the outline of one piece, as light. The first mesh keeps its far side from showing through.
export function genGhost(geometry, shared, own, strength, fill = 0.04) {
  const make = (body, options) =>
    Object.assign(
      new T.Mesh(
        geometry,
        new T.ShaderMaterial({
          glslVersion: T.GLSL3,
          uniforms: {...shared, ...own, strength, fill: {value: fill}},
          vertexShader: posedVertex,
          toneMapped: false,
          ...options,
          fragmentShader: `${inputs} uniform float strength, fill; ${noiseCode} ${pieceCode} void main() { limbNow = limbIs; digitNow = digitIs; if (severed(X, 1) > 0.) discard; ${body} }`,
        }),
      ),
      {frustumCulled: false},
    );
  return [
    Object.assign(make('result = vec4(0.);', {colorWrite: false}), {renderOrder: -2}),
    Object.assign(
      make(
        `float edge = 1. - abs(dot(normalize(N), normalize(cameraPosition - P))); result = vec4(.38, 1., .72, strength * (fill + .84 * smoothstep(.45, .92, edge)));`,
        {transparent: true, depthWrite: false},
      ),
      {renderOrder: -1},
    ),
  ];
}

// The rough end of a cut, or the inside of a chip. A box marks where to look, and rays go in from there.
// `frame` carries the box into the resting pose.
export function genInsideBox(frame, size, shared, own, {part, limb = 0, digit = 0, shard = false, mapped = false}) {
  const place = {value: new T.Matrix4()},
    back = {value: new T.Matrix4()},
    m = new T.Mesh(
      new T.BoxGeometry(2 * size.x, 2 * size.y, 2 * size.z),
      new T.ShaderMaterial({
        glslVersion: T.GLSL3,
        side: T.BackSide,
        defines: defineWalk(mapped, shared.fine.value),
        uniforms: {
          ...shared,
          ...own,
          place,
          back,
          shard: {value: shard},
          box: {value: size},
          boxIn: {value: frame},
          boxOut: {value: frame.clone().invert()},
          partOf: {value: part},
          limbOf: {value: limb},
          digitOf: {value: digit},
          mapped: {value: mapped},
        },
        vertexShader:
          'uniform mat4 place, boxIn; out vec3 X; void main() { vec4 x = boxIn * vec4(position, 1.); X = x.xyz; gl_Position = projectionMatrix * viewMatrix * place * x; }',
        fragmentShader: `in vec3 X; out vec4 result; uniform mat4 place, back, boxOut, whole; uniform vec3 box; uniform bool shard; uniform int partOf, limbOf, digitOf; ${noiseCode} ${lightCode} ${insideCode} ${damageCode} ${pieceCode} ${marchCode} ${walkCode} ${fleshLook} ${wetCode}
    void main() {
      limbNow = limbOf;
      digitNow = digitOf;
      vec3 eye = (back * vec4(cameraPosition, 1.)).xyz, ray = normalize(X - eye), e = (boxOut * vec4(eye, 1.)).xyz, d = mat3(boxOut) * ray, near3 = min((-box - e) / d, (box - e) / d);
      float t0 = max(0., max(near3.x, max(near3.y, near3.z))) + .0002, t1 = length(X - eye);
      // Between the flat sides of this piece, and as far past them as its cracks bend
      for (int i = 0; i < facets; i++) {
        float off = facet[i].w + (clean ? .0005 : .023) - dot(eye, facet[i].xyz), along = dot(ray, facet[i].xyz);
        if (along > 1e-4) t1 = min(t1, off / along);
        else if (along < -1e-4) t0 = max(t0, off / along);
        else if (off < 0.) discard;
      }
      if (t0 >= t1) discard;
      mat3 turn = mat3(place);
      vec3 x = eye + ray * t0;
      Found o;
      if (!walk(x, ray, t1 - t0, partOf, shard ? 1 : 2, normalize(transpose(turn) * SUN), o)) discard;
      vec3 P = (place * vec4(x, 1.)).xyz, V = normalize(cameraPosition - P);
      result = vec4(lightFlesh(x, P, V, o, partOf, 0., turn), 1.);
      vec4 clip = whole * vec4(P, 1.);
      gl_FragDepth = clip.z / clip.w * .5 + .5;
    }`,
      }),
    );
  m.frustumCulled = false;
  m.userData.put = M => {
    place.value.copy(M);
    back.value.copy(M).invert();
  };
  if (shard) {
    // The sun sees a plain egg instead of all that.
    const egg = new T.Mesh(eggShape, eggDark),
      stand = frame.clone().scale(size.clone().multiplyScalar(0.74)),
      {put} = m.userData;
    egg.layers.set(1);
    Object.assign(egg, {castShadow: true, frustumCulled: false, matrixAutoUpdate: false, visible: false}); // until it has a place
    m.add(egg);
    m.userData.put = M => {
      put(M);
      egg.matrix.multiplyMatrices(M, stand);
      egg.matrixWorldNeedsUpdate = true;
      egg.visible = true;
    };
  }
  return m;
}
const eggShape = new T.IcosahedronGeometry(1, 2),
  eggDark = new T.MeshBasicMaterial();
