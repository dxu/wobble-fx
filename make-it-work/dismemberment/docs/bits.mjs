import * as T from 'three';
import {ground} from './forest.mjs';
import {genDice} from './dice.mjs';
import {lightCode, noiseCode} from './light.mjs';
import {send} from './pass.mjs';

// Loose juice sacs and seeds. They fly, bounce once, and stay on the ground.
const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z),
  up = V(0, 1, 0),
  dummy = new T.Object3D();

// A drop with a pointed end. `profile` says how thick it is from bottom (-1) to top (1).
// `corners`: how many it has, up to 1
function genDrop(long, flat, corners, profile) {
  const g = new T.SphereGeometry(1, Math.ceil(16 * corners), Math.ceil(14 * corners)),
    p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i),
      k = profile(y);
    p.setXYZ(i, p.getX(i) * k, y * long, p.getZ(i) * k * flat);
  }
  g.computeVertexNormals();
  return g;
}

export class Bits {
  constructor(shared, group, phone, corners = 1) {
    this.dice = genDice(11);
    const vertexShader = `in float seed; out vec3 P, N, O; out float own;
      void main() {
        own = seed;
        O = position;
        vec4 p = instanceMatrix * vec4(position, 1.);
        P = p.xyz;
        N = transpose(inverse(mat3(instanceMatrix))) * normal;
        gl_Position = projectionMatrix * viewMatrix * p;
      }
      `;
    const kind = (geometry, count, body) => {
      const make = code =>
        new T.ShaderMaterial({
          glslVersion: T.GLSL3,
          uniforms: shared,
          vertexShader,
          fragmentShader: `in vec3 P, N, O; in float own; out vec4 result; ${noiseCode} ${lightCode} void main() { ${code} }`,
        });
      const mesh = new T.InstancedMesh(
        geometry,
        make(`vec3 n = normalize(N), V = normalize(cameraPosition - P); Skin s; s.open = .9 * nook(P, n); ${body}`),
        count,
      );
      geometry.setAttribute(
        'seed',
        new T.InstancedBufferAttribute(
          Float32Array.from({length: count}, () => this.dice()),
          1,
        ),
      );
      Object.assign(mesh, {frustumCulled: false, count: 0, castShadow: true, customDepthMaterial: make('result = vec4(1.);')});
      group.add(mesh);
      return {
        mesh,
        list: Array.from({length: count}, () => ({on: false, at: V(), velocity: V(), turn: new T.Quaternion(), spin: V(), size: 0, still: false})),
      };
    };
    this.sacks = kind(
      genDrop(2.3, 1, corners, y => (y > 0 ? 1 - 0.55 * y * y : 1)),
      phone ? 90 : 220,
      `n = normalize(n + (vec3(n3(O * 3. + own * 90.), n3(O * 3. + own * 90. + 4.), n3(O * 3. + own * 90. + 8.)) - .5) * .4);
      s.color = mix(vec3(.90, .20, .004), vec3(1., .42, .020), own) * (.85 + .3 * n3(O * 2. + own * 30.));
      s.soak = vec3(.75, .4, .1);
      s.rough = .12;
      s.shine = 1.3;
      result = vec4(lightUp(P, n, n, V, s), 1.);
      result.rgb += s.color * vec3(1., .7, .3) * SUNLIGHT * sunNow * .09;
      `,
    );
    this.pips = kind(
      genDrop(2.1, 0.7, corners, y => (y > -0.2 ? Math.max(0.02, 1 - ((y + 0.2) / 1.2) ** 1.7) ** 0.8 * 0.9 : 0.9)),
      46,
      `float line = n3(vec3(atan(O.z, O.x) * 6., O.y * .8, own * 40.));
      s.color = mix(vec3(.92, .82, .60), vec3(.80, .60, .32), smoothstep(.45, .75, n3(O * 1.4 + own * 50.))) * (.85 + .25 * line);
      s.soak = vec3(.4, .28, .14);
      s.rough = .22;
      s.shine = 1.;
      result = vec4(lightUp(P, n, n, V, s), 1.);
      `,
    );
  }
  clear() {
    for (const {list} of [this.sacks, this.pips]) for (const bit of list) bit.on = false;
  }
  #wild(size) {
    const {dice} = this;
    return V(dice() - 0.5, dice() - 0.5, dice() - 0.5).multiplyScalar(size);
  }
  #throw({list}, at, way, count, fast, around, size) {
    const {dice} = this;
    count = Math.round(count);
    for (const bit of list) {
      if (bit.on) continue;
      if (!count--) break;
      Object.assign(bit, {on: true, still: false, size: size()});
      bit.at.copy(at).add(this.#wild(around));
      bit.velocity
        .copy(way)
        .multiplyScalar(fast * (0.3 + dice()))
        .add(this.#wild(1.8))
        .add(V(0, 0.9 * dice() + 0.3, 0));
      bit.turn.setFromEuler(new T.Euler(dice() * 6, dice() * 6, 0));
      bit.spin.copy(this.#wild(30));
    }
  }
  throwSacks(at, way, count, fast = 1.6) {
    this.#throw(this.sacks, at, way, count, fast, 0.05, () => 0.0036 + 0.004 * this.dice());
  }
  throwPip(at, way, size = 0.0088) {
    this.#throw(this.pips, at, way, 1, 1.5, 0, () => size);
  }
  step(dt) {
    for (const {list, mesh} of [this.sacks, this.pips]) {
      let shown = 0;
      for (const bit of list) {
        if (!bit.on) continue;
        const {at, velocity, turn, spin, size} = bit;
        if (!bit.still) {
          velocity.y -= 9.8 * dt;
          at.addScaledVector(velocity, dt);
          const speed = spin.length(),
            floor = ground(at.x, at.z) + size;
          turn.premultiply(new T.Quaternion().setFromAxisAngle(spin.clone().divideScalar(speed || 1), speed * dt));
          if (at.y < floor) {
            at.y = floor;
            if (velocity.y < -1.2) {
              velocity.multiply(V(0.5, -0.25, 0.5));
              spin.multiplyScalar(0.4);
            } else {
              bit.still = true;
              turn.setFromUnitVectors(up, V(1, 0, 0).applyAxisAngle(up, this.dice() * 6.28));
            }
          }
        }
        dummy.position.copy(at);
        dummy.quaternion.copy(turn);
        dummy.scale.setScalar(size);
        dummy.updateMatrix();
        mesh.setMatrixAt(shown++, dummy.matrix);
      }
      mesh.count = shown;
      send(mesh.instanceMatrix, shown);
    }
  }
}
