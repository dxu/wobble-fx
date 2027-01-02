import * as T from 'three';
import {lightCode, noiseCode} from './light.mjs';

// A chef's knife, much too big for one orange. It swings through him in the plane of the
// cut, edge first, and comes out the other side wet. Lengths are in meters.
const {min, max, sin, cos, PI, exp} = Math,
  V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z),
  clamp = T.MathUtils.clamp,
  ease = t => {
    t = clamp(t, 0, 1);
    return t * t * (3 - 2 * t);
  };
const long = 0.92,
  tall = 0.205,
  thick = 0.011,
  grip = 0.4;
const reach = 0.8; // from the hand to the middle of the cut
const fast = 7.8; // how fast it turns, in radians a second
export const touch = -0.46; // the angle where its edge meets him
const wide = 1.25,
  slide = 1.35; // it swings from -wide to wide, and glides in from this far away

const spine = u => -0.05 * u ** 3.2,
  edge = u => -tall + (tall - 0.054) * u ** 2.7;

export class Knife {
  // `light`: what the orange's own shaders know about the light, for a level without shine. Then the knife uses a simple shader with that, or
  // Three.js would have to blur the whole sky just for it.
  constructor(juice, light = null) {
    this.juice = juice;
    this.group = new T.Group();
    this.flashes = new T.Group();
    this.wet = {value: 0};
    this.group.add(genBlade(this.wet, light), ...genHandle(light));
    this.group.traverse(part => {
      if (part.isMesh) Object.assign(part, {castShadow: true, frustumCulled: false});
    });
    this.group.visible = false;
    this.wake = genWake();
    this.flashes.add(this.wake);
    this.trail = [];
  }

  // Cut at a point, along `way`. `normal` stands on the cut, and the hand that holds it is on the side of `hand`.
  // `on` is called once, when the edge touches. A `dry` blade cuts nothing.
  swing({at, normal, way, hand, on = null, dry = false}) {
    const n = normal.clone().normalize(),
      w = way.clone().addScaledVector(n, -way.dot(n)).normalize(),
      deep = w.clone().cross(n);
    if (deep.dot(at.clone().sub(hand)) < 0) deep.negate();
    Object.assign(this, {at: at.clone(), way: w, deep, on, dry, angle: -wide});
    this.trail = [];
    this.wet.value = 0;
    this.group.visible = true;
  }
  get busy() {
    return this.group.visible;
  }
  stop() {
    this.group.visible = this.wake.visible = false;
    this.trail = [];
  }

  step(dt) {
    if (!this.busy) return;
    const n = max(1, Math.ceil(dt / 0.004));
    for (let i = 0; i < n; i++) {
      this.angle += (fast * dt) / n;
      this.#place();
      if (this.on && this.angle >= touch) {
        const on = this.on;
        this.on = null;
        on();
      }
      if (this.dry) continue;
      if (this.angle > touch) this.wet.value = clamp((this.angle - touch) / 0.8, 0, 1);
      if (this.angle > 0.38 && this.angle < 1.1 && this.juice) this.#drip(dt / n);
    }
    this.#drawWake();
    if (this.angle > wide) this.stop();
  }

  #place() {
    const {angle, at, way, deep, group} = this,
      off = slide * (ease((angle - 0.55) / (wide - 0.55)) - ease((-angle - 0.62) / (wide - 0.62)));
    const along = deep.clone().multiplyScalar(cos(angle)).addScaledVector(way, sin(angle)),
      ahead = way.clone().multiplyScalar(cos(angle)).addScaledVector(deep, -sin(angle)),
      hand = at.clone().addScaledVector(deep, -reach).addScaledVector(way, off);
    group.matrix.makeBasis(along, ahead.clone().negate(), along.clone().cross(ahead.clone().negate())).setPosition(hand.addScaledVector(along, 0.16));
    group.matrixAutoUpdate = false;
    group.matrixWorldNeedsUpdate = true;
    this.ahead = ahead;
    this.trail.unshift([V(0.1, -tall * 0.9, 0), V(long * 0.97, -0.075, 0)].map(p => p.applyMatrix4(group.matrix)));
    this.trail.length = min(this.trail.length, 24);
  }
  // Juice slides to the edge and flies off as the knife leaves.
  #drip(dt) {
    if (Math.random() > dt * 420) return;
    const u = 0.15 + 0.8 * Math.random(),
      p = V(long * u, edge(u), 0).applyMatrix4(this.group.matrix);
    this.juice.splash(p, this.ahead.clone().multiplyScalar(1.5 + 1.5 * u), {
      count: 1,
      ropes: Math.random() < 0.35 ? 1 : 0,
      spread: 0.22,
      size: 0.0065,
      around: 0.004,
    });
  }
  #drawWake() {
    const {position} = this.wake.geometry.attributes,
      {trail} = this;
    this.wake.visible = trail.length > 2;
    for (let i = 0; i < 24; i++) {
      const [a, b] = trail[min(i, trail.length - 1)];
      for (let j = 0; j <= 8; j++) position.setXYZ(i * 9 + j, a.x + ((b.x - a.x) * j) / 8, a.y + ((b.y - a.y) * j) / 8, a.z + ((b.z - a.z) * j) / 8);
    }
    position.needsUpdate = true;
  }
}

// ---- The blade: a wedge that gets thinner toward its edge and its tip ------------------
function genBlade(wet, light) {
  const across = 72,
    down = 14,
    at = [],
    uv = [],
    index = [];
  for (const side of [1, -1])
    for (let i = 0; i <= across; i++)
      for (let j = 0; j <= down; j++) {
        const u = i / across,
          v = j / down,
          y = spine(u) + (edge(u) - spine(u)) * v,
          bevel = v > 0.86 ? ((1 - v) / 0.14) * 0.34 : 1 - (v / 0.86) * 0.66;
        at.push(long * u, y, ((side * thick) / 2) * (1 - 0.62 * u) * bevel);
        uv.push(u, v);
      }
  const row = down + 1,
    half = (across + 1) * row;
  for (let i = 0; i < across; i++)
    for (let j = 0; j < down; j++) {
      const a = i * row + j,
        b = a + row;
      index.push(a, a + 1, b, b, a + 1, b + 1, half + a, half + b, half + a + 1, half + b, half + b + 1, half + a + 1);
    }
  for (let i = 0; i < across; i++) {
    const a = i * row,
      b = a + row;
    index.push(a, b, half + a, b, half + b, half + a);
  } // the spine
  for (let j = 0; j < down; j++) index.push(j, half + j, j + 1, j + 1, half + j, half + j + 1); // the heel
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(at, 3));
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  const flat = g.toNonIndexed(); // hard corners where the bevel starts
  flat.computeVertexNormals();
  if (light) return new T.Mesh(flat, simple(light, {wet}, simpleBlade));
  const steel = new T.MeshPhysicalMaterial({
    color: 0xe9eef2,
    metalness: 1,
    roughness: 0.2,
    envMapIntensity: 2.6,
    side: T.DoubleSide,
    fog: false,
    clearcoat: 0,
  });
  steel.onBeforeCompile = shader => {
    shader.uniforms.wet = wet;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 onBlade;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nonBlade = uv;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec2 onBlade;
${juiceCode}`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
float juice = juicy(onBlade), brushed = n2(vec2(onBlade.x * 9., onBlade.y * 420.));
diffuseColor.rgb *= .84 + .22 * brushed;
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.80, .20, .006), juice * .92);
`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        'float roughnessFactor = mix(roughness + .10 * brushed + (onBlade.y > .86 ? -.10 : 0.), .10, juice);',
      )
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = metalness * (1. - juice * .85);')
      .replace(
        '#include <opaque_fragment>',
        `// Polished steel shows the open sky wherever it tilts up.
float skyward = dot(reflect(-normalize(vViewPosition), normal), viewMatrix[1].xyz) * .5 + .5;
outgoingLight += (1. - juice) * vec3(.80, .90, .94) * (.05 + .32 * smoothstep(.35, .98, skyward + .10 * (brushed - .5) - .16 * onBlade.x) + .10 * smoothstep(.0, .5, onBlade.x) * smoothstep(.9, .3, onBlade.y)) * (onBlade.y > .86 ? 1.7 : 1.);
#include <opaque_fragment>`,
      );
  };
  return new T.Mesh(flat, steel);
}

const juiceCode = `uniform float wet;
// Hash without Sine by David Hoskins (MIT), https://www.shadertoy.com/view/4djSRW
float h2(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float n2(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  return mix(mix(h2(i), h2(i + vec2(1., 0.)), f.x), mix(h2(i + vec2(0., 1.)), h2(i + 1.), f.x), f.y);
}
float juicy(vec2 p) {
  float n = n2(p * vec2(26., 2.2)) * .46 + n2(p * vec2(61., 5.) + 4.) * .32 + n2(p * vec2(120., 16.)) * .22;
  return smoothstep(.0, .16, wet * (.40 + .22 * p.y) - n) * smoothstep(.02, .12, p.x);
}
`;
// The same knife in a simple shader: metal mirrors the forest in its own color, and everything else is only lit.
const simple = (light, uniforms, body) =>
  new T.ShaderMaterial({
    glslVersion: T.GLSL3,
    side: T.DoubleSide,
    uniforms: {...light, ...uniforms},
    vertexShader: `out vec3 P, N; out vec2 at;
void main() { vec4 p = modelMatrix * vec4(position, 1.); P = p.xyz; N = mat3(modelMatrix) * normal; at = uv; gl_Position = projectionMatrix * viewMatrix * p; }`,
    fragmentShader: `in vec3 P, N; in vec2 at; out vec4 result; ${noiseCode} ${lightCode}
vec3 metalUp(vec3 color, float metal, float rough, float mirror, out vec3 R) {
  vec3 n = normalize(N), V = normalize(cameraPosition - P), f0 = mix(vec3(.04), color, metal);
  if (!gl_FrontFacing) n = -n;
  R = reflect(-V, n);
  float seen = shadow(P, n);
  return color * (1. - metal) * (SUNLIGHT * .3183 * seen * max(0., dot(n, SUN)) + ambient(n)) + f0 * (around(R, rough) * mirror + SUNLIGHT * seen * gleam(n, V, SUN, rough, .012, 1.));
}
${body}`,
  });
const simpleBlade = `${juiceCode}
void main() {
  float juice = juicy(at), brushed = n2(vec2(at.x * 9., at.y * 420.));
  vec3 R, color = mix(vec3(.81, .86, .89) * (.84 + .22 * brushed), vec3(.80, .20, .006), juice * .92);
  color = metalUp(color, 1. - juice * .85, mix(.2 + .10 * brushed + (at.y > .86 ? -.10 : 0.), .10, juice), 2.6, R);
  float skyward = R.y * .5 + .5; // as below
  color += (1. - juice) * vec3(.80, .90, .94) * (.05 + .32 * smoothstep(.35, .98, skyward + .10 * (brushed - .5) - .16 * at.x) + .10 * smoothstep(.0, .5, at.x) * smoothstep(.9, .3, at.y)) * (at.y > .86 ? 1.7 : 1.);
  result = vec4(color, 1.);
}`,
  simplePart = 'uniform vec3 color; uniform float metal, rough; void main() { vec3 R; result = vec4(metalUp(color, metal, rough, 1. + metal, R), 1.); }';

// ---- A black handle with three rivets, and the steel collar in front of it ---------------
function genHandle(light) {
  const rows = 40,
    around = 28,
    at = [],
    index = [];
  for (let i = 0; i <= rows; i++)
    for (let j = 0; j <= around; j++) {
      const t = i / rows,
        a = (j / around) * 2 * PI,
        x = 0.012 - grip * t,
        end = min(1, Math.sqrt(max(0, 1 - ((t - 0.93) / 0.07) ** 2 * (t > 0.93 ? 1 : 0))) + 0.02),
        belly = 0.034 + 0.006 * sin(t * PI * 1.7 + 0.5) + 0.01 * ease((t - 0.72) / 0.25),
        y = -0.052 - 0.014 * t * t + sin(a) * belly * end,
        z = Math.sign(cos(a)) * Math.abs(cos(a)) ** 0.62 * 0.021 * end;
      at.push(x, y, z);
    }
  for (let i = 0; i < rows; i++)
    for (let j = 0; j < around; j++) {
      const a = i * (around + 1) + j,
        b = a + around + 1;
      index.push(a, b, a + 1, b, b + 1, a + 1);
    }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(at, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  const part = (color, metal, rough) => simple(light, {color: {value: new T.Color(color)}, metal: {value: metal}, rough: {value: rough}}, simplePart);
  const black = new T.Mesh(
      g,
      light
        ? part(0x15120f, 0, 0.42)
        : new T.MeshPhysicalMaterial({color: 0x15120f, roughness: 0.42, clearcoat: 0.35, clearcoatRoughness: 0.3, side: T.DoubleSide, fog: false}),
    ),
    steel = light ? part(0xe9eef2, 1, 0.22) : new T.MeshStandardMaterial({color: 0xe9eef2, metalness: 1, roughness: 0.22, envMapIntensity: 2, fog: false});
  const rivets = [0.1, 0.2, 0.3].map(x => {
    const m = new T.Mesh(new T.CylinderGeometry(0.0085, 0.0085, 0.0445, 28).rotateX(PI / 2), steel);
    m.position.set(-x, -0.054, 0);
    return m;
  });
  const collar = new T.Mesh(new T.BoxGeometry(0.03, 0.088, 0.03, 1, 1, 1), steel);
  collar.position.set(0.006, -0.052, 0);
  return [black, collar, ...rivets];
}

// ---- The streak of air behind the edge ------------------------------------------------
function genWake() {
  const g = new T.PlaneGeometry(1, 1, 8, 23),
    at = [];
  for (let i = 0; i < 24; i++) for (let j = 0; j <= 8; j++) at.push(i / 23, j / 8);
  g.setAttribute('uv', new T.Float32BufferAttribute(at, 2));
  const wake = new T.Mesh(
    g,
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      blending: T.AdditiveBlending,
      vertexShader: 'varying vec2 vAt; void main() { vAt = uv; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }',
      fragmentShader:
        'varying vec2 vAt; void main() { float gone = 1. - vAt.x; gl_FragColor = vec4(vec3(.82, .93, 1.) * gone * gone * (.10 + .55 * pow(vAt.y, 3.)) * smoothstep(1., .93, vAt.y) * smoothstep(0., .06, vAt.x), 1.); }',
    }),
  );
  wake.frustumCulled = false;
  wake.visible = false;
  return wake;
}
