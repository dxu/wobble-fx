import * as T from 'three';

// One solid piece that falls: it slides, topples, lands and rolls until it lies still.
// `points` are spots on its skin, in the resting pose. Wherever one of them presses into
// something, it gets a push back, and that push also turns the piece.
const {min, max, exp} = Math,
  V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);

export class Tumble {
  // `middle`: where it would balance. `matrix`: where it is now. `size`: about how big it is, in meters.
  constructor({points, middle, size, matrix, velocity, whirl}) {
    const scale = V();
    Object.assign(this, {
      points,
      velocity: velocity.clone(),
      whirl: whirl.clone(),
      at: middle.clone().applyMatrix4(matrix),
      turn: new T.Quaternion(),
      middle: middle.clone(),
      stiff: 1 / (0.34 * size * size),
      age: 0,
      calm: 0,
      bump: 0,
    });
    matrix.decompose(V(), this.turn, scale);
    this.arms = points.map(p => p.clone().sub(middle));
  }

  // `surfaces` are functions. Each one gets a point and answers {deep, out, grip}: how deep the point
  // is inside, the way out, and how much it rubs. Or null when the point is free.
  step(dt, surfaces) {
    const n = max(1, Math.ceil(dt / 0.003)),
      h = dt / n,
      {velocity, whirl, at, turn, stiff} = this;
    this.age += dt;
    this.bump = 0;
    for (let s = 0; s < n; s++) {
      velocity.y -= 9.8 * h;
      at.addScaledVector(velocity, h);
      const speed = whirl.length();
      if (speed > 1e-6) turn.premultiply(spin.setFromAxisAngle(axis.copy(whirl).divideScalar(speed), speed * h)).normalize();
      const touching = [];
      let deepest = 0,
        lift = null;
      for (const arm of this.arms) {
        const reach = arm.clone().applyQuaternion(turn),
          spot = reach.clone().add(at);
        for (const surface of surfaces) {
          const hit = surface(spot);
          if (!hit || hit.deep <= 0) continue;
          touching.push({reach, ...hit, pushed: 0});
          if (hit.deep > deepest) {
            deepest = hit.deep;
            lift = hit.out;
          }
        }
      }
      for (let pass = 0; pass < 6; pass++)
        for (const c of touching) {
          const {reach, out, grip} = c;
          moving.copy(whirl).cross(reach).add(velocity);
          const into = moving.dot(out),
            lever = axis.copy(reach).cross(out).lengthSq() * stiff + 1;
          // Fruit is soft: it takes most of the fall, and hardly bounces.
          const push = max(-c.pushed, (-into * (pass === 0 && into < -0.8 ? 1.14 : 1) + min(0.25, c.deep * 6)) / lever);
          c.pushed += push;
          this.#push(reach, out, push);
          if (pass === 0) this.bump = max(this.bump, -into);
          moving.copy(whirl).cross(reach).add(velocity);
          moving.addScaledVector(out, -moving.dot(out));
          const slip = moving.length();
          if (slip < 1e-5) continue;
          moving.divideScalar(slip);
          this.#push(reach, moving, -min(slip / (axis.copy(reach).cross(moving).lengthSq() * stiff + 1), grip * c.pushed));
        }
      if (lift) {
        at.addScaledVector(lift, max(0, deepest - 0.0015) * 0.25);
        whirl.multiplyScalar(exp(-h * 2.2));
        velocity.multiplyScalar(exp(-h * 0.5));
      }
    }
    this.calm = velocity.length() < 0.1 && whirl.length() < 0.55 ? this.calm + dt : 0;
  }
  #push(reach, way, size) {
    this.velocity.addScaledVector(way, size);
    this.whirl.addScaledVector(axis.copy(reach).cross(way), size * this.stiff);
  }

  // Where a resting point is now
  spot(p, to = V()) {
    return to.copy(p).sub(this.middle).applyQuaternion(this.turn).add(this.at);
  }
}
const spin = new T.Quaternion(),
  axis = V(),
  moving = V();
