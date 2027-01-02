import * as T from 'three';
import {ground} from './forest.mjs';
import {bumpCode} from './inside.mjs';
import {lightCode, noiseCode} from './light.mjs';
import {castShade, eyes, genEyeRoot} from './parts.mjs';
import {genBonePicture, writeBones} from './rig.mjs';
import {Spring} from './springs.mjs';

// An eye that was shot out. It is a soft, heavy ball that hangs from its socket by a bundle
// of fibers. It drops, jerks at the end of the bundle, swings and slaps against his cheek.
// Another hit tears the bundle, and then the eye rolls away with its own half of it.
const {min, max, exp, sin, cos, abs, sqrt, PI} = Math,
  V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z),
  clamp = T.MathUtils.clamp;
const nodes = 11,
  last = nodes - 1,
  half = 5,
  link = 0.0165,
  most = 72; // rows of corners along a fiber
const forward = V(0, 0, 1);

// The fibers of the bundle: how thick each one is, how far from the middle it runs, where it starts, how often it winds around, and what it's made of (0 pulp, 1 pith, 2 vein).
const fibers = [
  [0.005, 0.0042, 0, 1.1, 0],
  [0.0044, 0.0046, 2.2, 1.1, 0],
  [0.003, 0.0062, 4.1, 1.4, 1],
  [0.0017, 0.0085, 1.2, 0.7, 2],
  [0.0013, 0.01, 3.3, -0.6, 1],
  [0.001, 0.012, 5.2, 0.5, 1],
];

export class Eyeball {
  constructor(orange, i, way) {
    const {at, r} = eyes[i],
      seated = orange.eyes.meshes[i],
      top = this.#top(orange),
      look = orange.eyes.looks[i].value;
    Object.assign(this, {orange, i, r, kind: 'eye', cord: true, age: 0, whirl: V(), axis: V(0, 1, 0), soft: new Spring(6.5, 0.2)});
    this.turn = new T.Quaternion()
      .setFromRotationMatrix(new T.Matrix4().extractRotation(top))
      .multiply(new T.Quaternion().setFromRotationMatrix(new T.Matrix4().setFromMatrix3(look)));
    this.middle = at.clone().applyMatrix4(top);
    this.root = at.clone().add(V(at.x * 0.12, -r * 0.2, -r * 0.62));
    const start = this.root.clone().applyMatrix4(top),
      end = this.#knot();
    this.at = Array.from({length: nodes}, (_, k) => start.clone().lerp(end, k / last));
    this.was = this.at.map(p => p.clone());
    // The ball that hit it squeezes the socket, and out it plops.
    this.velocity = V(i ? -0.55 : 0.55, 0.55, 1.55)
      .transformDirection(top)
      .multiplyScalar(1.65)
      .addScaledVector(way, -0.15);
    this.whirl.set(-5, i ? -3 : 3, 2).applyQuaternion(this.turn);
    this.soft.velocity = 5;
    this.axis.copy(forward).applyQuaternion(this.turn);

    this.picture = genBonePicture(orange.rig.bones.length);
    this.turnTop = {value: new T.Matrix3()};
    this.pupil = {value: 0.16};
    const uniforms = {
      ...seated.material.uniforms,
      bones: {value: this.picture},
      turnTop: this.turnTop,
      look: {value: new T.Matrix3()},
      pupil: this.pupil,
      pulled: {value: 1},
    };
    this.eye = seated.clone();
    this.eye.material = seated.material.clone();
    this.eye.material.uniforms = uniforms;
    castShade(this.eye, seated.customDepthMaterial.clone());
    this.eye.customDepthMaterial.uniforms = uniforms;
    this.eye.visible = true;
    this.flesh = genEyeRoot(orange.rig, uniforms, i);
    Object.assign(this, {rows: Math.ceil(most * orange.corners), around: max(4, Math.ceil(8 * orange.corners))}); // how many corners a fiber has along it and around it
    this.rope = genRope(orange.shared, this.rows, this.around);
    this.meshes = [this.eye, this.flesh, this.rope];
    this.#pose();
    this.#drawRope();
  }
  #top({rig}) {
    return rig.matrices[rig.id.top];
  }
  #gaze() {
    return V(0, 0, 1).applyQuaternion(this.turn);
  }
  #knot() {
    return this.#gaze()
      .multiplyScalar(-this.r * 1.16)
      .add(this.middle);
  } // where the bundle grows out of the eye

  push(way) {
    this.velocity.addScaledVector(way, 2.2);
    this.whirl.set(way.z * 9, 0, -way.x * 9);
    this.#squeeze(way, -4);
  }
  snap(way) {
    this.cord = false;
    this.velocity.addScaledVector(way, 1.0).add(V(0, 1.2, 0));
    this.whirl.add(V(-7, 2, 3));
    this.#squeeze(way, -4);
    for (let k = 1; k < last; k++) this.was[k].copy(this.at[k]).addScaledVector(V(sin(k * 9), cos(k * 7), sin(k * 5)), 0.004); // both ends whip back
  }
  #squeeze(way, speed) {
    this.axis.copy(way).normalize();
    this.soft.velocity += speed;
  }

  step(dt, viewer) {
    const {orange, middle, velocity, r} = this,
      n = max(1, Math.ceil(dt / 0.004)),
      h = dt / n,
      before = V(),
      base = this.root.clone().applyMatrix4(this.#top(orange));
    this.age += dt;
    for (let s = 0; s < n; s++) {
      before.copy(middle);
      velocity.y -= 9.8 * h;
      middle.addScaledVector(velocity, h);
      this.#stepCord(h, base);
      const pressed = this.#keepOut(middle, r * 0.95),
        floor = ground(middle.x, middle.z) + r * 0.97,
        low = middle.y < floor,
        fell = velocity.y;
      if (low) middle.y = floor;
      velocity
        .copy(middle)
        .sub(before)
        .divideScalar(h)
        .multiplyScalar(exp(-h * (this.cord ? 1.1 : 0.5)));
      if (pressed) {
        // it slaps against his skin, and sticks to it a little
        const speed = -velocity.dot(push),
          hard = before.sub(middle).dot(push) / h;
        if (hard > 0.35) this.#squeeze(push, -min(5, hard * 3.2));
        velocity.multiplyScalar(exp(-h * 7)).addScaledVector(push, max(0, speed) * 0.15);
      }
      if (low) {
        if (fell < -0.6) {
          velocity.y = -fell * 0.26;
          this.#squeeze(V(0, 1, 0), fell * 3.4);
        }
        velocity.x *= exp(-h * 1.9);
        velocity.z *= exp(-h * 1.9);
        if (!this.cord && !(this.calm > 0.35)) this.whirl.lerp(V(velocity.z / r, 0, -velocity.x / r), 1 - exp(-h * 30));
      }
      this.#rotate(h);
      if (!this.cord && low && viewer) this.#stare(viewer, h);
    }
    this.soft.step(0, dt);
    this.pupil.value += (0.25 + 0.06 * sin(this.age * 11) * exp(-this.age * 1.4) - this.pupil.value) * (1 - exp(-dt * 5));
    this.#pose();
    this.#drawRope();
  }

  // The bundle: points that fall on their own, and are then pulled back to within a link of each other.
  #stepCord(h, base) {
    const {orange, at, was, middle, velocity} = this;
    for (let k = 0; k < nodes; k++) {
      d.copy(at[k])
        .sub(was[k])
        .multiplyScalar(exp(-h * 4));
      was[k].copy(at[k]);
      at[k].add(d);
      at[k].y -= 9.8 * h * h;
    }
    const knot = this.#knot(),
      slack = 1 + 0.9 * exp(-this.age * 5); // still stretchy at first
    for (let pass = 0; pass < 12; pass++) {
      if (!orange.burst) at[0].copy(base);
      at[last].copy(knot);
      for (let k = 0; k < last; k++) {
        if (!this.cord && k === half) continue;
        d.copy(at[k + 1]).sub(at[k]);
        const long = d.length() || 1e-6,
          rest = link * slack,
          a = k || orange.burst ? 1 : 0,
          b = k + 1 === last ? (this.cord ? 0.06 : 0) : 1;
        if (long < rest || a + b === 0) continue; // it can pull, but not push
        d.multiplyScalar((long - rest) / long / (a + b));
        at[k].addScaledVector(d, a);
        if (k + 1 < last) at[k + 1].addScaledVector(d, -b);
        else {
          knot.addScaledVector(d, -b);
          middle.addScaledVector(d, -b);
          at[last].copy(knot);
          this.whirl.add(
            arm
              .copy(knot)
              .sub(middle)
              .cross(d.multiplyScalar(-b))
              .multiplyScalar(0.1 / (this.r * this.r * h)),
          );
        }
      }
    }
    const tight = d.copy(at[last]).sub(at[last - 1]),
      speed = velocity.dot(tight.normalize());
    if (this.cord && speed > 0.5 && at[last].distanceTo(at[0]) > link * last * slack * 0.97) this.#squeeze(tight, speed * 1.6); // the jerk at the end of the drop pulls it long
    for (let k = orange.burst ? 0 : 3; k < last; k++) {
      this.#keepOut(at[k], 0.007);
      at[k].y = max(at[k].y, ground(at[k].x, at[k].z) + 0.005);
    }
  }
  // Its back pulls toward the bundle, his cheek is behind it, and the rest is swinging. So it ends up staring at the ground in front of him.
  #rotate(h) {
    if (this.cord) {
      const {orange, middle} = this,
        out = V().copy(middle).sub(orange.center).setY(0).normalize(),
        pull = V()
          .copy(this.at[last - 2])
          .sub(middle)
          .normalize(),
        goal = out
          .multiplyScalar(0.8)
          .add(V(sin(orange.heading), 0, cos(orange.heading)).multiplyScalar(0.55))
          .addScaledVector(pull, -0.62)
          .normalize();
      this.whirl.addScaledVector(this.#gaze().cross(goal), 118 * h).multiplyScalar(exp(-h * 4.2));
    }
    const speed = min(40, this.whirl.length());
    if (speed > 1e-4) this.turn.premultiply(turn.setFromAxisAngle(d.copy(this.whirl).normalize(), speed * h)).normalize();
  }
  // Once it has rolled to a stop, it turns to look at you.
  #stare(viewer, h) {
    this.calm = this.velocity.length() < 0.12 ? (this.calm ?? 0) + h : 0;
    if (this.calm < 0.35) return;
    this.whirl.addScaledVector(this.#gaze().cross(d.copy(viewer).sub(this.middle).normalize()), 90 * h).multiplyScalar(exp(-h * 9));
  }
  // His body is close to a ball. Leaves in `push` the way out of it.
  #keepOut(p, r) {
    const {center} = this.orange,
      far = push.copy(p).sub(center).length(),
      least = 0.3 + r;
    push.divideScalar(far);
    if (far >= least || this.age < 0.05) return false;
    p.addScaledVector(push, min(0.004, least - far));
    return true;
  }

  #pose() {
    const {middle, turn, axis, soft} = this,
      long = clamp(1 + soft.value, 0.8, 1.2),
      wide = 1 / sqrt(long),
      {x, y, z} = axis,
      k = long - wide;
    const stretch = new T.Matrix4().set(
      wide + k * x * x,
      k * x * y,
      k * x * z,
      0,
      k * x * y,
      wide + k * y * y,
      k * y * z,
      0,
      k * x * z,
      k * y * z,
      wide + k * z * z,
      0,
      0,
      0,
      0,
      1,
    );
    this.home(
      new T.Matrix4()
        .makeTranslation(middle.x, middle.y, middle.z)
        .multiply(stretch)
        .multiply(new T.Matrix4().makeRotationFromQuaternion(turn))
        .multiply(new T.Matrix4().makeTranslation(...eyes[this.i].at.clone().negate())),
      turn,
    );
  }
  // Puts the eye somewhere: `place` carries it there from the resting pose.
  home(place, facing = null) {
    this.matrix = place;
    writeBones(
      this.picture,
      this.orange.rig.bones.map(() => place),
    );
    this.turnTop.value.setFromMatrix4(facing ? new T.Matrix4().makeRotationFromQuaternion(facing) : new T.Matrix4().extractRotation(place));
  }

  #drawRope() {
    const {at, cord, drawn, rows, around} = this;
    if (drawn && drawn.cord === cord && at.every((p, k) => p.distanceToSquared(drawn.at[k]) < 1e-7)) return; // it lies still
    this.drawn = {cord, at: at.map(p => p.clone())};
    const {position, normal} = this.rope.geometry.attributes,
      whole = new T.CatmullRomCurve3(at),
      ends = cord ? null : [new T.CatmullRomCurve3(at.slice(0, half + 1)), new T.CatmullRomCurve3(at.slice(half + 1))];
    const tangent = V(),
      side = V(0.3, 0.9, 0.2),
      over = V(),
      p = V(),
      q = V(),
      knotSide = V(1, 0, 0).applyQuaternion(this.turn);
    for (let i = 0; i <= rows; i++) {
      const t = i / rows,
        late = t > 0.5,
        curve = cord ? whole : ends[+late],
        u = cord ? t : min(1, late ? t * 2 - 1 : t * 2),
        torn = cord ? 9 : max(0, abs(t - 0.5) - (rows < most ? 1 / rows : 0)); // with few rows, the last one on either side of a tear has to end in a point
      curve.getPoint(u, p);
      curve.getTangent(u, tangent);
      side
        .lerp(knotSide, t * t * 0.2)
        .addScaledVector(tangent, -side.dot(tangent))
        .normalize();
      over.copy(tangent).cross(side);
      const fan = 1 + 1.6 * exp(-t * 9) + 1.9 * exp(-(1 - t) * 16) + 2.6 * exp(-torn * 26),
        fat = 1 + 1.0 * exp(-t * 12) + 0.7 * exp(-(1 - t) * 14);
      fibers.forEach(([thick, off, phase, winds], f) => {
        const a0 = phase + winds * t * 2 * PI + 0.5 * sin(t * 9 + phase * 3),
          wander = off * fan * (1 + 0.35 * sin(t * 13 + phase * 5));
        q.copy(p)
          .addScaledVector(side, cos(a0) * wander)
          .addScaledVector(over, sin(a0) * wander);
        const lump = 1 + 0.22 * sin(t * 23 + phase * 7) + 0.16 * sin(t * 51 + phase * 3),
          r = thick * fat * lump * min(1, max(0, (torn - 0.004 - 0.03 * abs(sin(phase * 5))) * 14));
        // Straight into the lists, since this happens thousands of times for every picture
        for (let j = 0, o = 3 * (f * (rows + 1) + i) * (around + 1); j <= around; j++, o += 3) {
          const a = (j / around) * 2 * PI,
            c = cos(a),
            s = sin(a),
            x = side.x * c + over.x * s,
            y = side.y * c + over.y * s,
            z = side.z * c + over.z * s;
          normal.array[o] = x;
          normal.array[o + 1] = y;
          normal.array[o + 2] = z;
          position.array[o] = q.x + x * r;
          position.array[o + 1] = q.y + y * r;
          position.array[o + 2] = q.z + z * r;
        }
      });
    }
    position.needsUpdate = normal.needsUpdate = true;
  }
}
const push = V(),
  d = V(),
  arm = V(),
  turn = new T.Quaternion();

function genRope(shared, rows, around) {
  const g = new T.BufferGeometry(),
    count = fibers.length * (rows + 1) * (around + 1),
    index = [],
    at = [],
    kind = [];
  fibers.forEach(([, , phase, , made], f) => {
    for (let i = 0; i <= rows; i++)
      for (let j = 0; j <= around; j++) {
        at.push(i / rows, j / around);
        kind.push(made, phase);
      }
    for (let i = 0; i < rows; i++)
      for (let j = 0; j < around; j++) {
        const a = (f * (rows + 1) + i) * (around + 1) + j,
          b = a + around + 1;
        index.push(a, a + 1, b, b, a + 1, b + 1);
      }
  });
  g.setAttribute('position', new T.Float32BufferAttribute(new Float32Array(3 * count), 3));
  g.setAttribute('normal', new T.Float32BufferAttribute(new Float32Array(3 * count), 3));
  g.setAttribute('uv', new T.Float32BufferAttribute(at, 2));
  g.setAttribute('kind', new T.Float32BufferAttribute(kind, 2));
  g.setIndex(index);
  const vertexShader =
      'in vec2 kind; out vec3 P, N; out vec2 at; flat out vec2 made; void main() { at = uv; made = kind; P = position; N = normal; gl_Position = projectionMatrix * viewMatrix * vec4(P, 1.); }',
    make = body =>
      new T.ShaderMaterial({
        glslVersion: T.GLSL3,
        side: T.DoubleSide,
        uniforms: shared,
        vertexShader,
        fragmentShader: `in vec3 P, N; in vec2 at; flat in vec2 made; out vec4 result; ${noiseCode} ${lightCode} ${bumpCode} void main() { ${body} }`,
      });
  const rope = new T.Mesh(
    g,
    make(`vec3 V = normalize(cameraPosition - P), round = normalize(N); if (dot(round, V) < 0.) round = -round;
    float a = at.y * 6.2832, grain = n3(vec3(cos(a) * 2.6 + made.y * 9., sin(a) * 2.6, at.x * 22.)), fine = n3(vec3(cos(a) * 6., sin(a) * 6. + made.y * 5., at.x * 60.)), clot = smoothstep(.55, .75, n3(vec3(at.x * 9., made.y * 7., 3.)));
    vec3 pulp = mix(vec3(.62, .085, .006), vec3(1., .33, .020), grain * .8 + fine * .3), pith = mix(vec3(.86, .58, .27), vec3(.93, .78, .52), grain), vein = vec3(.50, .040, .010);
    Skin s;
    s.color = made.x < .5 ? mix(pulp, pith, smoothstep(.62, .8, fine) * .6) : made.x < 1.5 ? mix(pith, pulp, .25 + .6 * clot) : vein;
    s.soak = vec3(.60, .24, .07);
    s.rough = .15 + .15 * fine;
    s.shine = 1.1;
    s.open = .30 + .70 * nook(P, round);
    vec3 n = bumped(round, P, .0011 * (grain + fine * .5), 1.4);
    result = vec4(lightUp(P, n, round, V, s), 1.);
    result.rgb += s.color * SUNLIGHT * (.015 + .05 * sunNow);
    `),
  );
  rope.frustumCulled = false;
  return castShade(rope, make('result = vec4(1.);'));
}
