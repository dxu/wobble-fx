// The peel of the ball as one long strip. What has come off is a soft strip that remembers its curl:
// points held together by distances, the way cloth is simulated, except that it wants to stay curved.
import * as T from 'three';
import {ground} from './forest.mjs';
import {noiseCode, lightCode} from './light.mjs';
import {castShade} from './parts.mjs';
import {genDice} from './dice.mjs';
import {ribbon} from './inside.mjs';

const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z),
  rows = 230,
  cols = 3,
  around = 9,
  {sin, cos, PI, max, min, abs, sqrt} = Math; // points along it, across it, and drawn points across it

export class Ribbon {
  constructor(monster) {
    this.monster = monster;
    const n = rows * cols;
    this.rest = new Float32Array(3 * n);
    this.p = new Float32Array(3 * n);
    this.v = new Float32Array(3 * n);
    this.was = new Float32Array(3 * n);
    this.free = 0;
    this.speed = 0;
    this.dice = genDice(3);
    for (let i = 0; i < rows; i++)
      for (let j = 0; j < cols; j++) {
        const p = this.onPeel(i / (rows - 1), (j / (cols - 1) - 0.5) * 0.94);
        this.rest.set([p.x, p.y, p.z], 3 * (i * cols + j));
      }
    const links = [],
      add = (i, j, k, l, soft) => {
        if (k < 0 || k >= rows || l < 0 || l >= cols) return;
        const a = i * cols + j,
          b = k * cols + l;
        links.push([a, b, this.between(this.rest, a, b), soft]);
      };
    for (let i = 0; i < rows; i++)
      for (let j = 0; j < cols; j++) {
        add(i, j, i + 1, j, 1);
        add(i, j, i, j + 1, 1);
        add(i, j, i + 1, j + 1, 0.8);
        add(i, j, i + 1, j - 1, 0.8);
        add(i, j, i + 3, j, 0.1);
        add(i, j, i + 7, j, 0.05);
        if (!j) add(i, j, i, j + 2, 0.4);
      }
    links.sort((a, b) => max(a[0], a[1]) - max(b[0], b[1]));
    this.a = Int16Array.from(links, l => l[0]);
    this.b = Int16Array.from(links, l => l[1]);
    this.long = Float32Array.from(links, l => l[2]);
    this.soft = Float32Array.from(links, l => l[3]);
    this.last = Int16Array.from(links, l => Math.floor(max(l[0], l[1]) / cols));
    this.genMesh();
  }
  between(p, a, b) {
    return Math.hypot(p[3 * a] - p[3 * b], p[3 * a + 1] - p[3 * b + 1], p[3 * a + 2] - p[3 * b + 2]);
  }
  // A point on the resting peel: s along the ribbon, w across it, both in the units of one turn for w
  place(s, w) {
    const turn = s * ribbon.turns,
      down = ribbon.from + ((turn + w) / ribbon.turns) * (ribbon.to - ribbon.from);
    return {turn, down: min(PI - 0.02, max(0.02, down))};
  }
  onPeel(s, w) {
    const {turn, down} = this.place(s, w),
      a = turn * 2 * PI,
      u = V(sin(down) * sin(a), cos(down), sin(down) * cos(a));
    let r = 0.24;
    for (let k = 0; k < 26; k++) {
      const d = this.monster.depthAt(
        u
          .clone()
          .multiplyScalar(r)
          .add(V(0, 0.6, 0)),
      );
      if (abs(d) < 0.0004) break;
      r += max(-0.02, min(0.02, d));
    }
    return u.multiplyScalar(min(r, 0.315)).add(V(0, 0.6, 0));
  }
  genMesh() {
    const n = rows * around * 2,
      g = new T.BufferGeometry(),
      index = [],
      at = new Float32Array(2 * n),
      side = new Float32Array(2 * n);
    this.position = new T.BufferAttribute(new Float32Array(3 * n), 3);
    this.normal = new T.BufferAttribute(new Float32Array(3 * n), 3);
    for (let i = 0; i < rows; i++)
      for (let k = 0; k < 2 * around; k++) {
        const c = k < around ? k : 2 * around - 1 - k,
          {turn, down} = this.place(i / (rows - 1), (c / (around - 1) - 0.5) * 0.94),
          o = i * 2 * around + k;
        at[2 * o] = turn;
        at[2 * o + 1] = down / PI;
        side[2 * o] = k < around ? 0 : 1;
        side[2 * o + 1] = c / (around - 1);
        if (i < rows - 1) {
          const a = o,
            b = i * 2 * around + ((k + 1) % (2 * around)),
            d = 2 * around;
          index.push(a, b, a + d, b, b + d, a + d);
        }
      }
    g.setAttribute('position', this.position);
    g.setAttribute('normal', this.normal);
    g.setAttribute('uv', new T.BufferAttribute(at, 2));
    g.setAttribute('side', new T.BufferAttribute(side, 2));
    g.setIndex(index);
    g.setDrawRange(0, 0);
    const {shared, sheets} = this.monster,
      uniforms = {...shared, wrap: {value: sheets.wrap}},
      vertexShader =
        'in vec2 side; out vec3 P, N; out vec2 at, half0; void main() { at = uv; half0 = side; P = position; N = normal; gl_Position = projectionMatrix * viewMatrix * vec4(P, 1.); }';
    this.mesh = new T.Mesh(
      g,
      new T.ShaderMaterial({
        glslVersion: T.GLSL3,
        side: T.DoubleSide,
        uniforms,
        vertexShader,
        fragmentShader: `in vec3 P, N; in vec2 at, half0; out vec4 result; uniform sampler2D wrap; ${noiseCode} ${lightCode}
      void main() { vec3 V = normalize(cameraPosition - P), round = normalize(N); if (!gl_FrontFacing) round = -round; bool out0 = half0.x < .5; float edge = min(half0.y, 1. - half0.y); vec2 q = vec2(at.x, at.y); vec4 c = textureGrad(wrap, vec2(fract(q.x), q.y), dFdx(q), dFdy(q)); vec3 rest = vec3(q.x * 1.9, q.y * 1., half0.y); float thread = n3(rest * vec3(60., 160., 30.)) * .6 + n3(rest * vec3(210., 420., 90.)) * .4, height = out0 ? c.a * .008 : .0018 * thread;
        vec3 dx = dFdx(P), dy = dFdy(P);
        float hx = dFdx(height), hy = dFdy(height), area = dot(dx, cross(dy, round));
        vec3 g = sign(area) * (hx * cross(dy, round) + hy * cross(round, dx)) / max(abs(area), 1e-10), n = normalize(round - g * min(1., .8 / max(length(g), 1e-4)));
        Skin s;
        s.open = nook(P, n) * .9;
        s.shine = 1.;
        if (out0) { s.color = c.rgb; s.rough = .38; s.soak = vec3(.36, .13, .03); } else {
          s.color = vec3(.78, .620, .390) * (.70 + .42 * thread);
          s.color = mix(s.color, vec3(.84, .43, .13), .35 * smoothstep(.45, .7, n3(rest * vec3(9., 30., 3.))));
          s.color = mix(s.color, vec3(.80, .185, .006), smoothstep(.035, .0, edge) * .7);
          s.rough = .65;
          s.soak = vec3(.45, .28, .14);
        }
        vec3 light = lightUp(P, n, round, V, s); light += s.color * vec3(1., .45, .10) * SUNLIGHT * shadow(P, -round) * max(0., -dot(round, SUN)) * .10; result = vec4(light, 1.); }`,
      }),
    ); // peel lets some light through from behind
    this.mesh.frustumCulled = false;
    castShade(
      this.mesh,
      new T.ShaderMaterial({
        glslVersion: T.GLSL3,
        side: T.DoubleSide,
        uniforms,
        vertexShader,
        fragmentShader: 'out vec4 result; void main() { result = vec4(1.); }',
      }),
    );
  }
  reset() {
    this.free = 0;
    this.speed = 0;
    this.home = 0;
    this.v.fill(0);
    this.mesh.geometry.setDrawRange(0, 0);
  }
  start() {
    this.reset();
    this.speed = 0.36;
    this.follow(0, rows);
  }
  goHome() {
    if (this.free) {
      this.home = 1e-6;
      this.from = this.p.slice();
    }
    this.speed = 0;
  }
  // Peel that hasn't come off yet stays on him
  follow(from, to) {
    const e = this.monster.rig.matrices[this.monster.rig.id.top].elements,
      {rest: r, p} = this;
    for (let i = from * cols; i < to * cols; i++) {
      const x = r[3 * i],
        y = r[3 * i + 1],
        z = r[3 * i + 2];
      p[3 * i] = e[0] * x + e[4] * y + e[8] * z + e[12];
      p[3 * i + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
      p[3 * i + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
    }
  }
  step(dt) {
    const {monster: m} = this,
      peeled = m.shared.peeled;
    if (this.speed) {
      peeled.value = min(2, peeled.value + dt * this.speed * (peeled.value > 1 ? 2.4 : 1));
      this.free = min(rows, Math.floor(min(1, peeled.value) * (rows - 1)) + 1);
    }
    if (!this.free) return;
    if (this.home) {
      this.home += dt;
      const k = min(1, this.home / 0.8),
        e = k * k * (3 - 2 * k),
        {p, from} = this;
      this.follow(0, rows);
      for (let i = 0; i < p.length; i++) p[i] = from[i] + (p[i] - from[i]) * e;
      peeled.value = min(peeled.value, 1) * (k < 0.92 ? 1 : 0);
      this.draw();
      return;
    }
    this.follow(max(0, this.free - 1), rows);
    const {p, v, was, a, b, long, soft, last} = this,
      n = max(1, Math.ceil(dt / 0.0042)),
      h = dt / n,
      count = this.free * cols,
      c = m.center,
      fixed = (this.free < rows ? this.free - 1 : rows) * cols,
      R = 0.312;
    for (let s = 0; s < n; s++) {
      for (let i = 0; i < min(count, fixed); i++) {
        const o = 3 * i;
        was[o] = p[o];
        was[o + 1] = p[o + 1];
        was[o + 2] = p[o + 2];
        v[o + 1] -= 9.8 * h;
        p[o] += v[o] * h;
        p[o + 1] += v[o + 1] * h;
        p[o + 2] += v[o + 2] * h;
      }
      for (let r = 0; r < 5; r++)
        for (let k = 0; k < a.length && last[k] < this.free; k++) {
          const i = a[k],
            j = b[k],
            x = p[3 * j] - p[3 * i],
            y = p[3 * j + 1] - p[3 * i + 1],
            z = p[3 * j + 2] - p[3 * i + 2],
            l = sqrt(x * x + y * y + z * z) || 1e-9,
            f = ((l - long[k]) / l) * soft[k],
            wi = i < fixed ? 1 : 0,
            wj = j < fixed ? 1 : 0;
          if (!(wi + wj)) continue;
          const gi = (f * wi) / (wi + wj),
            gj = (f * wj) / (wi + wj);
          p[3 * i] += x * gi;
          p[3 * i + 1] += y * gi;
          p[3 * i + 2] += z * gi;
          p[3 * j] -= x * gj;
          p[3 * j + 1] -= y * gj;
          p[3 * j + 2] -= z * gj;
        }
      for (let i = 0; i < min(count, fixed); i++) {
        const o = 3 * i;
        if (c && i < fixed - 9 * cols) {
          const x = p[o] - c.x,
            y = p[o + 1] - c.y,
            z = p[o + 2] - c.z,
            l = sqrt(x * x + y * y + z * z);
          if (l < R && l > 1e-6) {
            const k = min(R / l, 1 + 0.0012 / l) - 1,
              dx = x * k,
              dy = y * k,
              dz = z * k;
            p[o] += dx;
            p[o + 1] += dy;
            p[o + 2] += dz;
            was[o] += dx * 0.9;
            was[o + 1] += dy * 0.9;
            was[o + 2] += dz * 0.9;
          }
        }
        const floor = ground(p[o], p[o + 2]) + 0.01,
          low = p[o + 1] < floor;
        if (low) p[o + 1] = floor;
        const drag = Math.exp(-(low ? 14 : 1.1) * h);
        v[o] = ((p[o] - was[o]) / h) * drag;
        v[o + 1] = ((p[o + 1] - was[o + 1]) / h) * Math.exp(-1.1 * h);
        v[o + 2] = ((p[o + 2] - was[o + 2]) / h) * drag;
      }
    }
    this.draw();
  }
  draw() {
    // rounds the strip across its width and gives it thickness
    const {p} = this,
      P = this.position.array,
      N = this.normal.array,
      q = V(),
      t = V(),
      s = V(),
      n = V(),
      get = (i, j, o) => {
        const k = 3 * (i * cols + j);
        return o.set(p[k], p[k + 1], p[k + 2]);
      },
      A = V(),
      B = V(),
      C = V(),
      D = V();
    const end = min(rows, this.free + 1);
    for (let i = 0; i < end; i++) {
      get(i, 0, A);
      get(i, 1, B);
      get(i, 2, C);
      get(min(rows - 1, i + 1), 1, t)
        .sub(get(max(0, i - 1), 1, D))
        .normalize();
      for (let k = 0; k < around; k++) {
        const u = k / (around - 1),
          a = (1 - u) * (1 - 2 * u),
          b = 4 * u * (1 - u),
          c = u * (2 * u - 1);
        q.set(0, 0, 0).addScaledVector(A, a).addScaledVector(B, b).addScaledVector(C, c);
        s.set(0, 0, 0)
          .addScaledVector(A, 4 * u - 3)
          .addScaledVector(B, 4 - 8 * u)
          .addScaledVector(C, 4 * u - 1)
          .normalize();
        n.copy(s).cross(t).normalize();
        const o = 3 * (i * 2 * around + k),
          e = 3 * (i * 2 * around + 2 * around - 1 - k),
          thick = 0.0125 * (1 - 0.55 * abs(2 * u - 1) ** 5);
        P[o] = q.x;
        P[o + 1] = q.y;
        P[o + 2] = q.z;
        N[o] = n.x;
        N[o + 1] = n.y;
        N[o + 2] = n.z;
        P[e] = q.x - n.x * thick;
        P[e + 1] = q.y - n.y * thick;
        P[e + 2] = q.z - n.z * thick;
        N[e] = -n.x;
        N[e + 1] = -n.y;
        N[e + 2] = -n.z;
      }
    }
    this.position.needsUpdate = this.normal.needsUpdate = true;
    this.mesh.geometry.setDrawRange(0, max(0, end - 1) * 2 * around * 6);
  }
}
