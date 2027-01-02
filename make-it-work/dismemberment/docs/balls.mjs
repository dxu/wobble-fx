import * as T from 'three';
import {ground} from './forest.mjs';
import {lightCode, noiseCode} from './light.mjs';

const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z),
  wild = size => V(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(size);

// Small orange balls with a cream stripe
function paint() {
  const c = document.createElement('canvas');
  c.width = 2048;
  c.height = 1024;
  const g = c.getContext('2d');
  g.fillStyle = '#ff6d1f';
  g.fillRect(0, 0, 2048, 1024);
  g.fillStyle = '#fff1d0';
  g.fillRect(0, 389, 2048, 145);
  g.fillStyle = '#12434a';
  for (const y of [400, 518]) g.fillRect(0, y, 2048, 5);
  g.fillStyle = '#edc273';
  g.fillRect(0, 0, 2048, 19);
  g.fillStyle = '#302c23';
  g.fillRect(0, 0, 2048, 8);
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
export class Balls {
  // `behind`: the picture without juice, which the air behind a ball bends. `corners`: how many a ball has, up to 1
  constructor({shared, group: scene, flashes}, behind, {size = 0.0105, corners = 1} = {}) {
    const geometry = new T.SphereGeometry(size, Math.ceil(64 * corners), Math.ceil(40 * corners)),
      material = new T.ShaderMaterial({
        glslVersion: T.GLSL3,
        uniforms: {...shared, coat: {value: paint()}},
        vertexShader:
          'out vec3 P, N; out vec2 at; void main() { at = uv; P = (modelMatrix * vec4(position, 1.)).xyz; N = mat3(modelMatrix) * normal; gl_Position = projectionMatrix * viewMatrix * vec4(P, 1.); }',
        fragmentShader: `in vec3 P, N; in vec2 at; out vec4 result; uniform sampler2D coat; ${noiseCode} ${lightCode} void main() { vec3 n = normalize(N), V = normalize(cameraPosition - P); Skin s; s.color = texture(coat, at).rgb; s.soak = vec3(.08); s.rough = .24; s.shine = 1.; s.open = 1.; result = vec4(lightUp(P, n, n, V, s), 1.); }`,
      });
    this.size = size;
    this.streak = {wide: 0.0062, long: 0.55, bright: 1}; // of the light behind a flying ball: in meters, and how strong it is
    this.add = () => {
      const mesh = new T.Mesh(geometry, material),
        tracer = genTracer();
      mesh.visible = tracer.visible = false;
      mesh.castShadow = true;
      scene.add(mesh);
      flashes.add(tracer);
      this.list.push({mesh, tracer, from: V(), v: V(), spin: V(), goal: null, age: 99});
    };
    this.list = [];
    for (let i = 0; i < 30; i++) this.add();
    // One ball at a time can leave rings in the air. They show how fast it is when everything else is slow.
    this.wake = {ball: null, strength: 0, mesh: genWake(behind, size)};
    flashes.add(this.wake.mesh);
  }
  get newest() {
    return this.list.reduce((a, b) => (b.age < a.age ? b : a));
  }
  clear() {
    this.wake.ball = null;
    for (const b of this.list) {
      b.mesh.visible = b.tracer.visible = false;
      b.age = 99;
    }
  }
  // `goal` says where the target is right now, and `land` is called when the ball gets there.
  fire(from, goal, pace, land) {
    const b = this.list.reduce((a, c) => (c.age > a.age ? c : a));
    Object.assign(b, {goal, pace, land, age: 0, free: false});
    b.mesh.visible = true;
    b.mesh.position.copy(from);
    b.from.copy(from);
    b.spin.set(70, 20, -40);
    b.v.copy(goal()).sub(from).normalize().multiplyScalar(pace);
  }
  step(dt) {
    for (const b of this.list) {
      b.age += dt;
      if (!b.mesh.visible) continue;
      const {position} = b.mesh,
        {v, spin} = b,
        turning = spin.length();
      if (turning > 1e-4) b.mesh.rotateOnWorldAxis(axis.copy(spin).divideScalar(turning), turning * dt);
      if (b.free) this.#roll(b, dt);
      else {
        const goal = b.goal(),
          left = goal.distanceTo(position);
        v.copy(goal).sub(position).normalize().multiplyScalar(b.pace);
        if (left > b.pace * dt) position.addScaledVector(v, dt);
        else {
          const way = v.clone().normalize();
          position.copy(goal).addScaledVector(way, -0.02);
          b.free = true;
          v.copy(way)
            .multiplyScalar(-1.5)
            .add(wild(1.6))
            .add(V(0, 1.2, 0));
          b.land(way);
        }
      }
      this.#trace(b);
    }
    this.#drawWake();
  }
  #drawWake() {
    const {ball, mesh, strength} = this.wake,
      {head, way, came, ...rest} = mesh.material.uniforms;
    mesh.visible = !!ball && !ball.free && strength > 0.01;
    if (!mesh.visible) return;
    head.value.copy(ball.mesh.position);
    way.value.copy(ball.v).normalize();
    came.value = ball.mesh.position.distanceTo(ball.from);
    rest.strength.value = strength;
  }
  #roll({mesh: {position}, v, spin}, dt) {
    v.y -= 9.8 * dt;
    position.addScaledVector(v, dt);
    const floor = ground(position.x, position.z) + this.size;
    if (position.y >= floor) return;
    position.y = floor;
    v.y = v.y < -0.6 ? -v.y * 0.5 : 0;
    v.x *= 0.8;
    v.z *= 0.8;
    spin.set(v.z / this.size, 0, -v.x / this.size).clampLength(0, 60);
  }
  // A short streak behind a flying ball, no longer than the way it came
  #trace({tracer, mesh, from, v, free}) {
    tracer.visible = !free && this.wake.ball?.tracer !== tracer;
    if (!tracer.visible) return;
    const {head, tail, wide, bright} = tracer.material.uniforms,
      {streak} = this,
      way = axis.copy(v).normalize();
    head.value.copy(mesh.position);
    tail.value.copy(mesh.position).addScaledVector(way, -Math.min(streak.long, mesh.position.distanceTo(from)));
    wide.value = streak.wide;
    bright.value = streak.bright;
  }
}
const axis = V();

function genTracer() {
  const tracer = new T.Mesh(
    new T.PlaneGeometry(1, 1),
    new T.ShaderMaterial({
      uniforms: {head: {value: V()}, tail: {value: V()}, wide: {value: 0}, bright: {value: 1}},
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      side: T.DoubleSide,
      vertexShader:
        'varying vec2 at; uniform vec3 head, tail; uniform float wide; void main() { at = uv; vec3 p = mix(tail, head, uv.x), out0 = normalize(cross(head - tail, cameraPosition - p) + 1e-9) * wide * mix(.05, 1., uv.x) * (uv.y * 2. - 1.); gl_Position = projectionMatrix * viewMatrix * vec4(p + out0, 1.); }',
      fragmentShader:
        'varying vec2 at; uniform float bright; void main() { float y = at.y * 2. - 1.; gl_FragColor = vec4(vec3(1.5, .46, .07) * bright * pow(at.x, 2.6) * (1. - y * y) * (1. - y * y), 1.); }',
    }),
  );
  tracer.frustumCulled = false;
  return tracer;
}

// Rings of thick air behind a ball. Each one bends what is behind it, like a lens.
const rings = 22,
  apart = 0.021; // meters
function genWake(behind, size) {
  const square = new T.InstancedBufferGeometry();
  square.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  square.setAttribute(
    'number',
    new T.InstancedBufferAttribute(
      Float32Array.from({length: rings}, (_, i) => rings - 1 - i),
      1,
    ),
  ); // the oldest first, so that newer ones cover it
  square.setIndex([0, 1, 2, 0, 2, 3]);
  square.instanceCount = rings;
  const wake = new T.Mesh(
    square,
    new T.ShaderMaterial({
      uniforms: {behind: {value: null}, head: {value: V()}, way: {value: V(0, 0, 1)}, came: {value: 0}, strength: {value: 0}},
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      toneMapped: false,
      // The rings stand still in the air, and grow. The ball leaves a new one every two centimeters.
      vertexShader: `attribute float number; uniform vec3 head, way; uniform float came; varying vec2 at; varying float far; varying vec4 middle, spot;
      void main() {
        far = (number + fract(came / ${apart.toFixed(3)})) * ${apart.toFixed(3)}; at = position.xy * 1.25;
        float wide = ${size.toFixed(4)} * (.95 + 1.9 * pow(far / .10, .62));
        vec3 side = normalize(cross(way, vec3(.1, 1., .2))), up = cross(side, way), c = head - way * (far + ${(size * 0.3).toFixed(4)});
        middle = projectionMatrix * viewMatrix * vec4(c, 1.);
        spot = projectionMatrix * viewMatrix * vec4(c + (side * at.x + up * at.y) * wide, 1.);
        gl_Position = far > came ? vec4(2., 2., 2., 1.) : spot;
      }`,
      fragmentShader: `uniform sampler2D behind; uniform float strength, came; varying vec2 at; varying float far; varying vec4 middle, spot;
      void main() {
        float rim = (length(at) - .84) / .16; if (abs(rim) > 1.) discard;
        float bump = (1. - rim * rim) * (1. - rim * rim), fade = strength * smoothstep(${(rings * apart).toFixed(3)}, .08, far) * smoothstep(.0, .012, far) * smoothstep(.0, .06, came - far);
        vec2 size = vec2(textureSize(behind, 0)), out0 = (spot.xy / spot.w - middle.xy / middle.w) * size; out0 /= max(length(out0), 1e-3);
        vec3 seen = texture2D(behind, gl_FragCoord.xy / size - out0 * rim * bump * .052 * fade * vec2(size.y / size.x, 1.)).rgb;
        gl_FragColor = vec4(seen * (1. - .55 * fade * bump * rim) + vec3(.10, .12, .12) * fade * bump * bump, smoothstep(0., .35, bump) * min(1., fade * 4.));
      }`,
    }),
  );
  wake.material.uniforms.behind.value = behind;
  return Object.assign(wake, {frustumCulled: false, visible: false});
}
