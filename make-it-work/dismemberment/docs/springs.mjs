// Springs that overshoot a little and settle. By Allen Chou: https://allenchou.net/2015/04/game-math-precise-control-over-numeric-springing/ (MIT)
import * as T from 'three';
function swing(x, v, goal, damping, speed, dt) {
  const f = 1 + 2 * dt * damping * speed,
    o = speed * speed,
    h = dt * o,
    d = 1 / (f + dt * h);
  return [(f * x + dt * v + dt * h * goal) * d, (v + h * (goal - x)) * d];
}
export class Spring {
  constructor(beats, damping, value = 0) {
    this.speed = beats * 2 * Math.PI;
    this.damping = damping;
    this.value = value;
    this.velocity = 0;
  }
  step(goal, dt) {
    [this.value, this.velocity] = swing(this.value, this.velocity, goal, this.damping, this.speed, dt);
    return this.value;
  }
}
export class Spring3 {
  constructor(beats, damping, value) {
    this.speed = beats * 2 * Math.PI;
    this.damping = damping;
    this.value = new T.Vector3().copy(value ?? this.zero);
    this.velocity = new T.Vector3();
  }
  get zero() {
    return {x: 0, y: 0, z: 0};
  }
  step(goal, dt) {
    for (const a of ['x', 'y', 'z'])
      [this.value[a], this.velocity[a]] = swing(this.value[a], this.velocity[a], goal[a], this.damping, this.speed, dt);
    return this.value;
  }
}
