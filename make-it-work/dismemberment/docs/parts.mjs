import * as T from 'three';
import {genDice} from './dice.mjs';
import {bumpCode, damageCode, insideCode} from './inside.mjs';
import {lightCode, noiseCode} from './light.mjs';
import {pieceCode} from './piece.mjs';
import {boneCode} from './rig.mjs';

// Everything on him that isn't peel: eyes and their lids, seeds for teeth, a stem and
// two leaves. All of it hangs on his bones.
const {PI, sin, cos, sqrt, abs, min, max} = Math,
  V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);

// The same mouth as in model/shape.hpp
const mouthLine = x => 0.624 - 1.25 * x * x + 0.13 * x,
  lipHeight = x => 0.0315 * sqrt(max(0, 1 - (x / 0.112) ** 2));
const ballFront = (x, y) => 0.293 * sqrt(max(0, 1 - (x / 0.3) ** 2 - ((y - 0.6) / 0.284) ** 2));

// Collects small shapes that hang on bones into one mesh.
class Gatherer {
  constructor() {
    Object.assign(this, {position: [], normal: [], uv: [], bone: [], weight: [], tag: [], index: []});
  }
  // `point(t, a)` gives a point for how far along (0 to 1) and around (an angle) it is.
  add(rows, around, point, {bones, tag, closed = true}) {
    const base = this.position.length / 3,
      grid = Array.from({length: rows + 1}, (_, i) => Array.from({length: around + 1}, (_, j) => point(i / rows, (j / around) * 2 * PI)));
    grid.forEach((row, i) =>
      row.forEach((p, j) => {
        const along = grid[min(rows, i + 1)][j].clone().sub(grid[max(0, i - 1)][j]),
          left = closed ? (j + around - 1) % around : max(0, j - 1),
          right = closed ? (j + 1) % around : min(around, j + 1);
        const n = row[right].clone().sub(row[left]).cross(along);
        if (n.lengthSq() < 1e-16) {
          const other = grid[i ? i - 1 : 1];
          n.copy(p).sub(
            other[0]
              .clone()
              .add(other[around >> 1])
              .multiplyScalar(0.5),
          );
        }
        n.normalize();
        const [first, second = 0, share = 0] = typeof bones === 'function' ? bones(i / rows) : bones;
        this.position.push(p.x, p.y, p.z);
        this.normal.push(n.x, n.y, n.z);
        this.uv.push(i / rows, j / around);
        this.bone.push(first, second, 0, 0);
        this.weight.push(1 - share, share, 0, 0);
        this.tag.push(...tag);
      }),
    );
    for (let i = 0; i < rows; i++)
      for (let j = 0; j < around; j++) {
        const a = base + i * (around + 1) + j,
          b = a + around + 1;
        this.index.push(a, a + 1, b, b, a + 1, b + 1);
      }
  }
  geometry() {
    const g = new T.BufferGeometry();
    for (const [name, size] of [
      ['position', 3],
      ['normal', 3],
      ['uv', 2],
      ['bone', 4],
      ['weight', 4],
      ['tag', 2],
    ])
      g.setAttribute(name, new T.Float32BufferAttribute(this[name], size));
    g.setIndex(this.index);
    return g;
  }
}

const vertexShader = `${boneCode}
in vec2 tag; out vec3 P, X, N; out vec2 at; flat out vec2 kind;
void main() {
  mat4 m = posed();
  X = position;
  at = uv;
  kind = tag;
  vec4 p = m * vec4(position, 1.);
  P = p.xyz;
  N = mat3(m) * normal;
  gl_Position = projectionMatrix * viewMatrix * p;
}
`;
const head = 'in vec3 P, X, N; in vec2 at; flat in vec2 kind; out vec4 result;';

function genMesh(geometry, uniforms, fragmentShader, {side = T.FrontSide, vertex = vertexShader, gone = 'false'} = {}) {
  const make = (body, side) =>
    new T.ShaderMaterial({
      glslVersion: T.GLSL3,
      side,
      uniforms,
      vertexShader: vertex,
      fragmentShader: `${head} ${noiseCode} ${lightCode} ${pieceCode} ${body.replace('void main() {', `void main() { if (severed(X, 2) > .004 || ${gone}) discard;`)}`,
    });
  const mesh = new T.Mesh(geometry, make(fragmentShader, side));
  mesh.frustumCulled = false;
  return castShade(mesh, make(fragmentShader.replace(/void main\(\) \{[\s\S]*$/, 'void main() { result = vec4(1.); }'), T.DoubleSide));
}
// A hole in him needs the same hole in his shadow, so every part brings its own shadow material.
export function castShade(mesh, dark) {
  mesh.castShadow = true;
  mesh.customDepthMaterial = dark;
  return mesh;
}

// ---- Teeth. They are the orange's own seeds. ---------------------------------
export function genTeeth(rig, shared) {
  const g = new Gatherer(),
    dice = genDice(41),
    teeth = [];
  for (const [upper, list] of [
    [
      false,
      [
        [-0.056, 0.92, -0.2],
        [-0.014, 1.1, 0.06],
        [0.036, 0.88, -0.06],
        [0.074, 1.0, 0.24],
      ],
    ],
    [
      true,
      [
        [-0.032, 0.88, 0.1],
        [0.018, 1.02, -0.08],
      ],
    ],
  ])
    for (const [x, size, lean] of list) {
      const s = upper ? 1 : -1,
        y = mouthLine(x) + s * (lipHeight(x) + 0.0075),
        at = V(x, y, ballFront(x, y) - 0.0185),
        way = V(lean, -s, 0.16).normalize(),
        long = 0.043 * size,
        wide = 0.0128 * size,
        id = teeth.length;
      const across = V(1, 0, 0).addScaledVector(way, -way.x).normalize(),
        out = way.clone().cross(across),
        bend = (dice() - 0.5) * 0.16 * long;
      teeth.push({at, upper, id});
      g.add(
        20,
        20,
        (t, a) => {
          const r = wide * (t < 0.34 ? sqrt(1 - (1 - t / 0.34) ** 2 * 0.6) : (1 - ((t - 0.34) / 0.66) ** 1.7) ** 0.85);
          return at
            .clone()
            .addScaledVector(way, t * long)
            .addScaledVector(across, cos(a) * r + bend * t * t)
            .addScaledVector(out, sin(a) * r * 0.8);
        },
        {bones: [rig.id[upper ? 'top' : 'jaw']], tag: [id, 0]},
      );
    }
  const mesh = genMesh(
    g.geometry(),
    shared,
    `uniform int teethGone;
    void main() {
      vec3 V = normalize(cameraPosition - P), n = normalize(N);
      float line = n3(vec3(at.y * 30. + kind.x * 9., at.x * 2.6, kind.x)), stain = fbm(X * 70. + kind.x);
      vec3 c = mix(vec3(.86, .74, .50), vec3(.93, .88, .74), smoothstep(.1, .6, at.x)) * (.90 + .16 * line);
      c = mix(c, vec3(.74, .46, .19), smoothstep(.50, .72, stain) * .45);
      c = mix(c, vec3(.80, .40, .10), smoothstep(.34, .05, at.x) * .6);
      n = normalize(n + (vec3(line, n3(X * 600.), n3(X * 600. + 5.)) - .5) * .07);
      Skin s;
      s.color = c;
      s.soak = vec3(.40, .28, .16);
      s.rough = .17;
      s.shine = 1.1;
      s.open = nook(P, n) * mix(.55, 1., smoothstep(.05, .6, at.x));
      result = vec4(lightUp(P, n, normalize(N), V, s), 1.);
    }`,
    {gone: '(teethGone >> int(kind.x + .5) & 1) == 1'},
  );
  mesh.userData.teeth = teeth;
  return mesh;
}

// ---- Eyes --------------------------------------------------------------------
export const eyes = [
  {at: V(0.092, 0.733, 0.218), r: 0.074},
  {at: V(-0.087, 0.719, 0.233), r: 0.059},
];
// The clear window in front of the iris stands out from the ball, like on a real eye.
const windowCode = `uniform mat3 look; uniform float pupil;
float rimAngle() { return pupil * .55 + .32; } // how far the iris reaches, seen from the middle of the eye
float windowHeight(float away) { float u = min(1., away / (rimAngle() + .10)); return .080 * (1. - u * u) * (1. - u * u); }`;
const eyeCode = `${windowCode} uniform float pulled; // 1 once it has left its socket
// d: which way from the middle of the eye, v: the way to the camera, light: the way to the sun, all in the eye's own frame. Gives its color.
// bulge: the way the wet surface faces. glass: 1 over the iris. film: how much juice sticks to it.
vec3 eyeColor(vec3 d, vec3 v, vec3 light, out vec3 bulge, out float glass, out float film) {
  float away = acos(clamp(d.z, -1., 1.)), rim = rimAngle(), u = min(1., away / (rim + .10)); glass = smoothstep(rim + .07, rim - .05, away);
  vec3 outward = vec3(d.xy * d.z, -dot(d.xy, d.xy)) / max(length(d.xy), 1e-4); bulge = normalize(d + outward * .32 * u * (1. - u * u) / (rim + .10));
  // The white is never white: it is creamy in front, and gets redder and blotchier toward the back.
  float blotch = fbm(d * 5. + 3.), back = smoothstep(.60, 1.55, away + .5 * (blotch - .5));
  vec3 c = mix(vec3(.83, .79, .70), vec3(.80, .43, .22), back * .75);
  c *= .92 + .16 * n3(d * 9.);
  c = mix(c, vec3(.66, .70, .70), .35 * smoothstep(rim + .22, rim + .02, away));
  // Veins fork on their way to the iris, and fade before they reach it. Each one keeps to its own lane around the eye.
  float spin = atan(d.y, d.x) / 6.2831853 + .5, veins = 0.;
  for (int k = 0; k < 3; k++) {
    float lanes = k == 0 ? 11. : k == 1 ? 23. : 47., bend = (n3(vec3(away * 4.5, spin * 9., float(k) * 5. + 2.)) - .5) * (k == 0 ? .055 : .040) + (n3(vec3(away * 15., spin * 14., float(k) * 5. + 6.)) - .5) * .014, lane = (spin + bend) * lanes, id = mod(floor(lane), lanes), luck = h13(vec3(id, float(k), 3.)), luck2 = h13(vec3(id, float(k), 8.));
    float off = abs(fract(lane) - .3 - .4 * luck2) / lanes * 6.2831853 * sin(clamp(away, .3, 1.57)), begins = rim + .12 + .55 * luck, wide = (k == 0 ? .011 : k == 1 ? .0065 : .0042) * (.35 + .9 * smoothstep(begins, begins + .7, away));
    veins = max(veins, smoothstep(wide * 1.6, wide * .3, off) * smoothstep(begins, begins + .18, away) * (k == 0 ? .95 : .70) * step(k == 0 ? .25 : .40, luck2));
  }
  c = mix(c, vec3(.62, .060, .028), veins * .80);
  if (away < rim + .08) {
    vec3 r = refract(-v, bulge, 1. / 1.35);
    float t = (cos(rim) - .045 - d.z * (1. + windowHeight(away))) / min(r.z, -.15);
    vec2 p = d.xy + r.xy * max(t, 0.);
    float l = length(p) / sin(rim), spoke = atan(p.y, p.x), hole = sin(pupil) / sin(rim);
    float wander = .5 * n3(vec3(p * 9., 4.)), fiber = n3(vec3(cos(spoke) * 9. + wander, sin(spoke) * 9., l * 1.8)) * .45 + n3(vec3(cos(spoke) * 24., sin(spoke) * 24. + wander, l * 3.)) * .35 + n3(vec3(cos(spoke) * 58., sin(spoke) * 58., l * 6.)) * .20, collar = hole + (1. - hole) * (.30 + .10 * (n3(vec3(cos(spoke) * 5., sin(spoke) * 5., 7.)) - .5));
    vec3 iris = mix(vec3(.012, .25, .23), vec3(.080, .78, .62), smoothstep(.28, .70, fiber));
    iris = mix(iris, vec3(.42, .62, .20) * (.45 + .9 * fiber), smoothstep(collar + .10, collar - .06, l) * .70);
    iris *= 1. - .45 * smoothstep(.07, .0, abs(l - collar)) * (1. - fiber);
    // the window gathers the light on the far side of the iris
    iris *= mix(1., .10, smoothstep(.70, 1.02, l));
    iris *= .62 + .80 * smoothstep(.55, -.9, dot(p, light.xy) / sin(rim) * 1.2);
    iris = mix(iris, vec3(.003), smoothstep(hole + .05, hole - .03, l));
    c = mix(iris, c, smoothstep(.92, 1.10, l + .025 * (n3(vec3(cos(spoke) * 7., sin(spoke) * 7., 2.)) - .5)));
  }
  film = 0.; if (pulled > .5) { // smears that dried in streaks, and drops that hang on
    vec3 w = d * vec3(9., 3.2, 9.) + 11., s = w + 2.2 * (vec3(n3(d * 7.), n3(d * 7. + 4.), n3(d * 7. + 8.)) - .5) + .7 * (vec3(n3(d * 21.), n3(d * 21. + 4.), n3(d * 21. + 8.)) - .5);
    film = smoothstep(.63, .73, fbm(s) + .26 * smoothstep(1.0, 2.1, away)) * (.35 + .4 * n3(d * 16.));
    vec3 g = d * 6.5 + 2., cell = floor(g), f = fract(g) - .5;
    float lucky = h13(cell + 2.7), size = .12 + .24 * lucky * lucky;
    vec3 o = (vec3(h13(cell + 5.1), h13(cell + 9.3), h13(cell + 2.9)) - .5) * (1. - 2. * size);
    float inside = 1. - dot(f - o, f - o) / (size * size);
    if (h13(cell + 7.7) < .34 && inside > 0.) film = max(film, inside * (2. - inside));
  }
  return c;
}
// lids: how far the upper and the lower lid's rim are from here, in eye radii.
vec3 eyeLight(vec3 c, float glass, float film, vec3 P, vec3 world, vec3 bulged, vec3 V, vec2 lids) {
  float under = smoothstep(-.02, .42, lids.x), corner = smoothstep(-.02, .20, lids.y), open = mix(under * mix(.5, 1., corner), 1., pulled);
  float thick = smoothstep(.02, .5, film); vec3 wetN = normalize(mix(bulged, bumped(world, P, .0030 * film, .9), step(.001, film) * pulled));
  c = mix(c, mix(c * vec3(1., .42, .05), vec3(1., .30, .008), .55), thick * .85);
  Skin s;
  s.color = c;
  s.soak = vec3(.44, .28, .16) * (1. - glass);
  s.rough = .34;
  s.shine = .18;
  s.open = (.12 + .88 * open) * nook(P, world);
  vec3 col = lightUp(P, normalize(mix(world, bulged, .25)), world, V, s) * mix(vec3(.42, .27, .20), vec3(1.), smoothstep(0., .8, open)) * .80;
  // Everything sits under a thin layer of tears, which mirrors the sun, the forest, and one bright gap in the leaves behind the camera.
  float seen = shadow(P, world), F = .028 + .97 * pow(1. - max(0., dot(wetN, V)), 5.);
  col += SUNLIGHT * seen * gleam(wetN, V, SUN, .055, .0025, .035) * 1.1;
  vec3 R = reflect(-V, wetN), side = normalize(cross(V, vec3(0., 1., 0.))), up = cross(side, V);
  vec2 gap = vec2(dot(R, side) + .34, dot(R, up) - .24);
  gap += .07 * (vec2(n3(vec3(gap * 13., 1.)), n3(vec3(gap * 13., 5.))) - .5);
  float pane = smoothstep(1.15, .75, length(gap / vec2(.13, .17))) * step(0., dot(R, V));
  col += around(R, .03) * F * mix(.30, 1., open) * 1.4 + vec3(1.5, 1.6, 1.55) * pane * mix(.07, 1., glass) * smoothstep(.0, .5, open) * .9;
  // tears collect along the lower lid
  float brim = smoothstep(.055, .020, lids.y) * smoothstep(-.02, .006, lids.y) * (1. - pulled);
  col = mix(col, col * vec3(1., .80, .62) + around(normalize(R + vec3(0., .5, 0.)), .10) * .30 + SUNLIGHT * seen * .035, brim);
  return col;
}`;
const eyeVertex = `${boneCode} ${windowCode} uniform vec3 eyeAt; uniform float eyeR;
in vec2 tag; out vec3 P, X, N; out vec2 at; flat out vec2 kind;
void main() {
  mat4 m = posed();
  vec3 d = normalize(position - eyeAt);
  X = eyeAt + d * eyeR * (1. + windowHeight(acos(clamp(dot(d, look[2]), -1., 1.))));
  at = uv;
  kind = tag;
  vec4 p = m * vec4(X, 1.);
  P = p.xyz;
  N = mat3(m) * normal;
  gl_Position = projectionMatrix * viewMatrix * p;
}
`;
export function genEyes(rig, shared) {
  const looks = eyes.map(() => ({value: new T.Matrix3()})),
    pupils = eyes.map(() => ({value: 0.3}));
  const meshes = eyes.map(({at, r}, i) => {
    const g = new T.SphereGeometry(r, 80, 56).rotateX(PI / 2).translate(...at),
      n = g.attributes.position.count,
      fill = (size, f) =>
        new T.Float32BufferAttribute(
          Array.from({length: n * size}, (_, k) => f(k % size)),
          size,
        );
    g.setAttribute(
      'bone',
      fill(4, k => (k ? 0 : rig.id.top)),
    );
    g.setAttribute(
      'weight',
      fill(4, k => (k ? 0 : 1)),
    );
    g.setAttribute(
      'tag',
      fill(2, () => i),
    );
    return genMesh(
      g,
      {
        ...shared,
        look: looks[i],
        pupil: pupils[i],
        pulled: {value: 0},
        eyeAt: {value: at},
        eyeR: {value: r},
        upperLid: shared['upperLid' + i],
        lowerLid: shared['lowerLid' + i],
        turnTop: shared.turnTop,
      },
      `uniform mat3 turnTop; uniform vec3 eyeAt, upperLid, lowerLid; uniform float eyeR; ${bumpCode} ${eyeCode}
      void main() {
        mat3 toEye = transpose(look), toHead = transpose(turnTop);
        vec3 V = normalize(cameraPosition - P), world = normalize(N), d0 = normalize(X - eyeAt), bulge;
        float glass, film;
        vec3 c = eyeColor(toEye * d0, toEye * (toHead * V), toEye * (toHead * SUN), bulge, glass, film);
        result = vec4(eyeLight(c, glass, film, P, world, normalize(turnTop * (look * bulge)), V, -vec2(dot(upperLid, d0), dot(lowerLid, d0))), 1.);
      }`,
      {vertex: eyeVertex},
    );
  });
  return {meshes, looks, pupils};
}

// ---- What tears loose behind an eye: a cap of pulp with four straps, which used to turn the eye, and a stalk for the fibers.
export function genEyeRoot(rig, uniforms, i) {
  const g = new Gatherer(),
    {at, r} = eyes[i],
    dice = genDice(60 + i),
    phases = Array.from({length: 6}, () => dice() * 7),
    wave = (a, k) => sin(a * k + phases[k % 6]);
  const reach = a =>
    0.74 +
    0.12 * wave(a, 3) +
    0.05 * wave(a, 7) +
    0.035 * wave(a, 13) +
    0.025 * wave(a, 22) +
    [0, 1, 2, 3].reduce((sum, k) => {
      const off = Math.atan2(sin(a - (k * PI) / 2 - 0.4), cos(a - (k * PI) / 2 - 0.4));
      return max(sum, (0.52 + 0.26 * sin(phases[k])) * Math.exp(-((off / 0.24) ** 4)));
    }, 0);
  g.add(
    34,
    96,
    (t, a) => {
      const turn = t * reach(a),
        torn = max(0, 1 - (1 - t) / 0.14),
        thick =
          0.03 +
          0.075 * (1 - t) ** 0.7 +
          0.018 * wave(a, 5) * (1 - t) +
          0.012 * sin(a * 24 + phases[1] + t * 3) * sin(PI * min(1, t * 1.2)) +
          0.035 * torn * (0.5 + 0.5 * wave(a, 9)),
        stalk = 0.2 * Math.exp(-((turn / 0.19) ** 2));
      const far = r * (t > 0.985 ? 0.995 : 1.004 + thick * (1 - 0.55 * torn) + stalk);
      return at.clone().add(V(sin(turn) * cos(a) * far, sin(turn) * sin(a) * far, -cos(turn) * far));
    },
    {bones: [rig.id.top], tag: [i, 0]},
  );
  return genMesh(
    g.geometry(),
    uniforms,
    `${bumpCode} void main() {
      vec3 V = normalize(cameraPosition - P), round = normalize(N); if (dot(round, V) < 0.) round = -round; float a = at.y * 6.2832, t = at.x;
      float thread = n3(vec3(cos(a) * 17. + 2. * t, sin(a) * 17., t * 3.)), fine = n3(vec3(cos(a) * 44., sin(a) * 44. + 1.5 * t, t * 7.)), web = smoothstep(.62, .82, fbm(vec3(cos(a) * 5., sin(a) * 5., t * 6.) + 4.)), edge = smoothstep(.72, 1., t);
      Skin s;
      s.color = mix(vec3(.60, .075, .005), vec3(1., .31, .018), clamp(thread * .9 + fine * .25, 0., 1.));
      s.color = mix(s.color, vec3(.92, .68, .38), clamp(web * .55 + edge * .45 * fine, 0., 1.));
      s.soak = vec3(.62, .25, .06);
      s.rough = .16 + .14 * fine;
      s.shine = 1.1;
      s.open = nook(P, round);
      vec3 n = bumped(round, P, .0016 * thread + .0008 * fine + .0010 * web, 1.5);
      result = vec4(lightUp(P, n, round, V, s), 1.);
    result.rgb += s.color * SUNLIGHT * (.015 + .05 * sunNow);
    }`,
    {side: T.DoubleSide},
  );
}

// ---- Eyelids: half of a hollow ball with a round rim, a little bigger than the eye. Turning one opens and shuts the eye.
export function genLids(rig, shared, wrap) {
  return eyes.flatMap(({at, r}, i) =>
    ['upper', 'lower'].map((which, k) => {
      const outer = r * 1.135,
        inner = r * 1.012,
        middle = (outer + inner) / 2,
        half = (outer - inner) / 2,
        profile = [];
      for (let j = 0; j <= 22; j++) profile.push([outer * sin(((j / 22) * PI) / 2), outer * cos(((j / 22) * PI) / 2)]);
      for (let j = 1; j <= 8; j++) profile.push([middle + half * cos((j / 8) * PI), -half * 1.4 * sin((j / 8) * PI)]);
      profile.push([inner, r * 0.2]);
      const g = new T.LatheGeometry(
          profile.reverse().map(([x, y]) => new T.Vector2(x, y)),
          64,
        ),
        pivot = {value: new T.Matrix3()};
      const mesh = genMesh(
        g,
        {
          ...shared,
          pivot,
          wrap: {value: wrap},
          eyeAt: {value: at},
          eyeR: {value: r},
          own: {value: i * 2 + k},
          hollow: shared['hollow' + i],
          topBone: {value: rig.id.top},
        },
        `${insideCode} ${damageCode} uniform sampler2D wrap; uniform float eyeR, own, hollow; uniform vec3 eyeAt; in vec3 D;
      void main() {
        // a torn rim
        if (hollow > .01 && (X - eyeAt).z < eyeR * .115 * min(1., hollow * 4.)) discard;
        if (hollow > .01 && D.y < eyeR * hollow * (.02 + .34 * n3(D * 46. + own * 3.) * n3(D * 120.) * 1.6)) discard;
        vec3 V = normalize(cameraPosition - P), round = normalize(N);
        if (!gl_FrontFacing) round = -round;
        vec3 d = normalize(D);
        vec2 flat0 = d.xy / (1.15 + d.z) * 1.6 * eyeR;
        vec2 q = vec2(.12 + own * .23, .40 + own * .07) + flat0 / vec2(1.885, -.942);
        vec4 c = texture(wrap, q);
        float rim = smoothstep(.10, -.02, D.y / eyeR), height = c.a * .010 * (1. - rim), fold = .0016 * exp(-pow((D.y / eyeR - .26) / .05, 2.));
        height -= fold * (1. - hollow);
        height += hollow * eyeR * (.055 * n3(vec3(D.x * 34. + 3. * n3(D * 30.), D.y * 90., own)) + .03 * n3(D * 120.));
        vec3 dx = dFdx(P), dy = dFdy(P);
        float hx = dFdx(height), hy = dFdy(height), area = dot(dx, cross(dy, round));
        vec3 slope = sign(area) * (hx * cross(dy, round) + hy * cross(round, dx)) / max(abs(area), 1e-10), n = normalize(round - slope * min(1., .7 / max(length(slope), 1e-4)));
        Skin s;
        s.color = mix(c.rgb, vec3(1., .42, .05), .35 * rim);
        s.color *= 1. - .30 * fold / .0016;
        s.rough = .36;
        s.soak = vec3(.36, .13, .03);
        s.shine = 1.;
        s.open = nook(P, n) * mix(.55, 1., smoothstep(-.2, .6, d.z));
        if (length(D) < eyeR * 1.05) s.color *= .35;
        result = vec4(lightUp(P, n, round, V, s), 1.);
      }`,
        {
          side: T.DoubleSide,
          gone: 'bare(X, 0) > .5',
          vertex: `uniform highp sampler2D bones; uniform mat3 pivot; uniform vec3 eyeAt; uniform float eyeR, own, hollow; uniform int topBone; out vec3 P, X, N, D; out vec2 at; flat out vec2 kind;
      void main() {
        mat4 m = transpose(mat4(texelFetch(bones, ivec2(0, topBone), 0), texelFetch(bones, ivec2(1, topBone), 0), texelFetch(bones, ivec2(2, topBone), 0), vec4(0., 0., 0., 1.)));
        at = uv;
        kind = vec2(0.);
        D = position;
        vec3 q = pivot * position;
        float flatten = mix(1., .30, hollow);
        q.y -= eyeR * hollow * (own < .5 || own > 1.5 && own < 2.5 ? .20 : -.02) * smoothstep(0., eyeR, q.z);
        q.z = q.z * flatten + eyeR * .10 * hollow;
        X = eyeAt + q;
        vec4 p = m * vec4(X, 1.);
        P = p.xyz;
        N = mat3(m) * normalize(pivot * normal / vec3(1., 1., flatten));
        gl_Position = projectionMatrix * viewMatrix * p;
      }
      `,
        },
      );
      return Object.assign(mesh, {pivot: pivot.value, eye: i, upper: !k});
    }),
  );
}

// ---- Stem and leaves -----------------------------------------------------------
export function genGreens(rig, shared) {
  const g = new Gatherer(),
    {stem, leaf} = rig.id,
    base = V(0, 0.858, 0);
  g.add(
    18,
    18,
    (t, a) => {
      const r =
        (0.0118 - 0.0028 * t + 0.005 * Math.exp(-t * 14) + 0.0036 * Math.exp(-(((t - 1) / 0.1) ** 2))) *
        (1 + 0.08 * cos(a * 3 + t * 4)) *
        (t > 0.995 ? 0.05 : 1);
      return base.clone().add(V(cos(a) * r + 0.02 * t * t, t * 0.066, -sin(a) * r - 0.006 * t * t));
    },
    {bones: [stem], tag: [0, 0]},
  );
  // The little green star that stays on a picked orange
  g.add(
    6,
    60,
    (t, a) => {
      const lobe = 0.5 + 0.5 * cos(a * 5),
        r = 0.01 + (0.013 + 0.02 * lobe ** 0.8) * t;
      return base.clone().add(V(cos(a) * r, 0.009 - 0.005 * t + 0.008 * lobe * t * t * (1.2 - t), sin(a) * r));
    },
    {bones: [stem], tag: [0, 1]},
  );
  for (const [from, way, up, long, wide, curl, id] of [
    [V(0.008, 0.893, -0.002), V(0.9, 0.52, 0.26), V(-0.35, 1, 0.1), 0.268, 0.061, 1.02, 1],
    [V(-0.002, 0.886, 0.002), V(-0.86, 0.56, 0.24), V(0.4, 1, 0.2), 0.172, 0.04, 0.95, 2],
  ]) {
    const u = way.normalize(),
      side = up.cross(u).normalize(),
      over = u.clone().cross(side);
    g.add(
      44,
      26,
      (t, a) => {
        const k = a / PI - 1,
          half = wide * max(0.02, sin(PI * min(1, t * 0.97 + 0.02) ** 0.8)) ** 0.85,
          bend = curl * t * t,
          d = u.clone().multiplyScalar(cos(bend)).addScaledVector(over, -sin(bend)),
          n = over.clone().multiplyScalar(cos(bend)).addScaledVector(u, sin(bend));
        return from
          .clone()
          .addScaledVector(d, long * t)
          .addScaledVector(side, k * half)
          .addScaledVector(n, abs(k) * half * 0.34 + 0.0042 * sin(t * 19 + k) * k * k);
      },
      {bones: t => [stem, leaf, min(1, t * 2.2)], tag: [id, 2], closed: false},
    );
  }
  return genMesh(
    g.geometry(),
    shared,
    `void main() {
      vec3 V = normalize(cameraPosition - P), round = normalize(N);
      if (!gl_FrontFacing) round = -round;
      vec3 n = round;
      Skin s;
      s.shine = 1.;
      s.open = nook(P, n);
      if (kind.y > 1.5) {
        float k = at.y * 2. - 1., t = at.x, rib = smoothstep(.050, .012, abs(k)), line = abs(fract(t * 9. - abs(k) * 1.5) - .5), veins = smoothstep(.10, .02, line) * smoothstep(1., .45, abs(k)), puff = smoothstep(.0, .5, line);
        vec3 c = mix(vec3(.026, .115, .010), vec3(.060, .215, .014), fbm(X * 22.) * .5 + .5 * puff);
        c = mix(c, vec3(.26, .40, .08), max(rib * .9, veins * .50));
        c = mix(c, vec3(.13, .26, .02), smoothstep(.75, 1., abs(k)) * .4);
        s.color = c;
        s.soak = vec3(.10, .16, .02);
        s.rough = .34;
        float height = .0011 * puff * (1. - rib) + .0004 * n3(X * 260.);
        vec3 dx = dFdx(P), dy = dFdy(P);
        float hx = dFdx(height), hy = dFdy(height), area = dot(dx, cross(dy, round));
        vec3 slope = sign(area) * (hx * cross(dy, round) + hy * cross(round, dx)) / max(abs(area), 1e-10);
        n = normalize(round - slope * min(1., .7 / max(length(slope), 1e-4)));
        // leaves are thin, so light on one side shows on the other
        vec3 col = lightUp(P, n, round, V, s);
        col += c * vec3(1.5, 1.9, .5) * (SUNLIGHT * shadow(P, -round) * max(0., -dot(round, SUN)) * .30 + ambient(-round) * .55);
        result = vec4(col, 1.);
        return;
      }
      float grain = n3(vec3(at.y * 40., at.x * 5., 1.));
      vec3 c = kind.y > .5 ? mix(vec3(.10, .15, .025), vec3(.22, .24, .055), grain) : mix(vec3(.13, .13, .032), vec3(.23, .18, .065), grain);
      if (at.x > .97 && kind.y < .5) c = vec3(.50, .36, .18) * (.7 + .5 * grain);
      n = normalize(n + (vec3(grain, n3(X * 420.), n3(X * 420. + 5.)) - .5) * .5);
      s.color = c;
      s.soak = vec3(.05);
      s.rough = .70;
      result = vec4(lightUp(P, n, round, V, s), 1.);
    }`,
    {side: T.DoubleSide},
  );
}
