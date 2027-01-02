// How he gets around, with whatever limbs he has left:
//   two legs   walk, with an actor's zombie walk fitted to his body
//   one leg    hop
//   no legs    crawl on his hands
//   nothing    roll. He is an orange, after all.
// He stays in place and the ground moves toward him, so every step returns how far he got.
import * as T from 'three';
import {Spring, Spring3} from './springs.mjs';

const {sin, cos, PI, min, max, abs} = Math,
  V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z),
  Q = () => new T.Quaternion(),
  sides = ['left', 'right'],
  ease = t => t * t * (3 - 2 * t),
  clamp = (x, a = 0, b = 1) => max(a, min(b, x));
const up = V(0, 1, 0),
  front = V(0, 0, 1),
  turned = (x, y, z) => Q().setFromEuler(new T.Euler(x, y, z, 'YXZ'));
const size = 0.37; // of the actor's steps
const human = {
  left: V(0.10746, 0.00139, 0),
  right: V(-0.10746, 0.00139, 0),
  knee: V(0, -0.43744, 0),
  ankle: V(0, -0.43214, 0),
  toe: V(0, -0.097, 0.19152),
};

export class Walker {
  // `time`: where in the walk he starts, in seconds
  constructor(rig, actor, time = 2.2) {
    Object.assign(this, {rig, actor, time, age: 0, gait: 'walk', phase: 0, rolled: 0, stagger: 0, low: 0});
    this.middle = V(0, 0.6, 0);
    this.lift = new Spring(3.0, 0.6, 0);
    this.lean = new Spring3(1.7, 0.42);
    this.shift = new Spring3(2.6, 0.7);
    this.kick = new Spring3(2.4, 0.34);
    this.spin = new Spring3(2.3, 0.24);
    this.squash = new Spring(4.0, 0.2);
    this.jaw = new Spring(4.5, 0.5, 0);
    this.leaf = new Spring3(2.6, 0.14);
    this.arms = sides.map(() => ({
      lag: new Spring3(1.5, 0.3),
      hold: new Spring3(3.1, 0.4),
      last: null,
      speed: V(),
      plant: V(),
      from: V(),
      flying: false,
    }));
    this.feet = sides.map((s, i) => ({at: V((i ? -1 : 1) * 0.14, 0.08, 0), from: V(), flying: false, pitch: 0}));
    actor.at(this.time);
    this.lastZ = actor.root.z;
    this.low = 9;
    for (let t = 0; t < actor.seconds; t += 0.1) {
      actor.at(t);
      for (const s of sides) this.low = min(this.low, this.ankleGoal(s).y);
    }
  }
  // Take over someone's pose, with everything that is still swinging.
  follow(other) {
    const copy = (to, from) => {
      for (const [k, v] of Object.entries(from)) {
        if (v instanceof Spring) Object.assign(to[k], {value: v.value, velocity: v.velocity});
        else if (v instanceof Spring3) {
          to[k].value.copy(v.value);
          to[k].velocity.copy(v.velocity);
        } else if (v?.isVector3 || v?.isQuaternion) to[k] = v.clone();
        else if (typeof v === 'number' || typeof v === 'string' || typeof v === 'boolean') to[k] = v;
      }
    };
    copy(this, other);
    other.arms.forEach((a, i) => copy(this.arms[i], a));
    other.feet.forEach((f, i) => copy(this.feet[i], f));
  }
  ankleGoal(side) {
    const a = this.actor,
      S = side === 'left' ? 'Left' : 'Right';
    return a.root
      .clone()
      .add(human[side].clone().applyQuaternion(a.joint('Hips')))
      .add(human.knee.clone().applyQuaternion(a.joint(S + 'Hip')))
      .add(human.ankle.clone().applyQuaternion(a.joint(S + 'Knee')));
  }
  // A hit shoves him, turns him and shakes his peel.
  push(point, impulse, limb) {
    this.kick.velocity.addScaledVector(impulse, 0.22);
    this.spin.velocity.add(
      point
        .clone()
        .sub(this.center ?? this.middle)
        .cross(impulse)
        .multiplyScalar(6.5),
    );
    this.squash.velocity -= impulse.length() * 0.3;
    this.stagger = min(1, this.stagger + 0.55);
    this.jaw.velocity += 5;
    sides.forEach((s, i) => this.arms[i].lag.velocity.addScaledVector(impulse, limb?.startsWith(s) ? 3.2 : 1.1));
  }
  // legs and arms: how much is left of each, 1 to 0. cut: the flat side he sits on, if he was cut in two.
  // `held` puts his body somewhere else, such as where it fell: {center, turn, share, limp, base, ground}.
  step(dt, {legs = [1, 1], arms = [1, 1], cut = null} = {}) {
    const {rig} = this;
    this.age += dt;
    this.stagger = max(0, this.stagger - dt * 1.5);
    const gait = legs[0] === 1 && legs[1] === 1 ? 'walk' : max(...legs) === 1 ? 'hop' : max(...arms) > 0.3 ? 'crawl' : 'roll';
    if (gait !== this.gait) this.change(gait);
    rig.reset();
    const goal = {x: 0, y: 0, z: 0, turn: Q(), hips: null, ahead: 0},
      pace = 1 - 0.8 * ease(this.stagger);
    this[gait](goal, dt, pace * (this.hurry ?? 1), {legs, arms, cut});
    this.stiffness = this.stiff ? min(1, (this.stiffness ?? 0) + dt * 9) : 0;
    if (this.stiffness >= 1) goal.hips = null;
    else if (goal.hips) goal.hips.slerp(goal.turn, this.stiffness);
    this.placeBall(goal, dt);
    this.face(dt);
    sides.forEach((s, i) => this.moveArm(s, i, dt, gait, arms[i]));
    sides.forEach((s, i) => this.moveLeg(s, i, gait, legs[i]));
    rig.solve();
    return goal.ahead;
  }
  change(gait) {
    this.gait = gait;
    this.phase = 0;
    if (this.turn) {
      this.fromTurn = this.turn.clone();
      this.fromLift = this.lift.value;
      this.fromX = this.x;
      this.fromZ = this.z;
      this.mixing = 1;
      this.rolled = 0;
    }
    for (const [i, s] of sides.entries()) {
      this.arms[i].plant.copy(this.rig.spot(s + 'Hand'));
      this.arms[i].flying = false;
      this.arms[i].blend = 1;
      this.arms[i].fromUpper = this.arms[i].upper?.clone();
      this.arms[i].fromFore = this.arms[i].fore?.clone();
      this.feet[i].flying = false;
      this.feet[i].start = this.feet[i].at.clone();
    }
  }

  walk(goal, dt, pace) {
    const a = this.actor;
    this.time += dt * 1.22 * pace;
    a.at(this.time);
    goal.ahead = (a.root.z - this.lastZ) * size;
    this.lastZ = a.root.z;
    const chest = new T.Euler().setFromQuaternion(Q().slerpQuaternions(a.joint('Chest4'), a.joint('Head'), 0.3), 'YXZ'),
      hip = new T.Euler().setFromQuaternion(a.joint('Hips'), 'YXZ');
    goal.turn = turned(chest.x * 0.35 + 0.02, chest.y * 1.0, chest.z * 1.35);
    goal.hips = turned(hip.x * 0.4, hip.y * 1.1, hip.z * 1.2);
    goal.x = a.root.x * size * 1.5;
    goal.y = (a.root.y - a.height) * size * 1.8 - 0.02;
  }
  hop(goal, dt, pace, {legs}) {
    const i = legs[0] >= legs[1] ? 0 : 1,
      s = i ? -1 : 1,
      foot = this.feet[i],
      cycle = 0.78,
      land = 0.46,
      stride = 0.2;
    this.phase = (this.phase + (dt / cycle) * max(0.35, pace)) % 1;
    const u = this.phase,
      air = (u - land) / (1 - land);
    let roll = -s * 0.16,
      pitch = 0.09;
    goal.x = -s * -0.045;
    if (u < land) {
      if (foot.flying) {
        this.squash.velocity -= 1.3;
        foot.flying = false;
      }
      foot.at.y = 0.08;
      foot.pitch = 0;
      goal.y = -0.06 * sin((PI * u) / land) - 0.015;
      pitch += 0.12 * sin((PI * u) / land);
    } else {
      if (!foot.flying) {
        foot.flying = true;
        foot.from.copy(foot.at);
        this.squash.velocity += 1;
      }
      goal.ahead = (stride / cycle / (1 - land)) * dt * pace;
      goal.y = 0.34 * air * (1 - air) - 0.015;
      foot.at.lerpVectors(foot.from, V(s * 0.055, 0.08, stride * (1 - air) * 0.9 + 0.02), ease(air));
      foot.at.y = 0.08 + 0.44 * air * (1 - air);
      foot.pitch = 0.5 * sin(2 * PI * air) * (1 - air);
    }
    foot.at.z -= foot.flying ? 0 : goal.ahead;
    goal.turn = turned(pitch, 0.06 * sin(this.age * 2), roll);
  }
  crawl(goal, dt, pace, {arms, cut}) {
    const two = arms[0] > 0.3 && arms[1] > 0.3,
      cycle = two ? 1.45 : 1.3,
      swing = 0.4;
    this.phase = (this.phase + (dt / cycle) * max(0.3, pace)) % 1;
    let pull = 0,
      twist = 0,
      roll = 0;
    this.arms.forEach((h, i) => {
      if (arms[i] <= 0.3) return;
      const s = i ? -1 : 1,
        u = (this.phase + (two ? i * 0.5 : 0)) % 1,
        reach = 0.47 - 0.2 * (1 - arms[i]);
      if (u < swing) {
        if (!h.flying) {
          h.flying = true;
          h.from.copy(h.plant);
        }
        const k = ease(u / swing);
        h.plant.lerpVectors(h.from, V(s * (two ? 0.27 : 0.15), 0.03, reach), k);
        h.plant.y = 0.03 + 0.2 * sin(PI * k);
        twist -= s * 0.2 * sin(PI * k);
      } else {
        if (h.flying) {
          h.flying = false;
          this.squash.velocity -= 0.4;
        }
        h.plant.y = 0.03;
        const k = (u - swing) / (1 - swing);
        pull += sin(PI * k) ** 1.5;
        twist += s * 0.16 * sin(PI * k);
        roll -= s * 0.13 * sin(PI * k);
      }
    });
    goal.ahead = (two ? 0.27 : 0.29) * pull * pace * dt;
    for (const h of this.arms) if (!h.flying) h.plant.z -= goal.ahead;
    if (!cut) {
      goal.y = -0.322 + 0.01 * pull;
      goal.turn = turned(0.12 - 0.09 * pull, twist, roll);
      return;
    }
    // Cut in two, he sits flat on what's left of him and drags himself along.
    goal.y = this.middle.clone().sub(cut.o).dot(cut.a) - 0.6 - 0.02 + 0.008 * pull;
    goal.turn = turned(-0.03 * pull, twist, roll * 0.1).multiply(Q().setFromUnitVectors(cut.a, up));
  }
  roll(goal, dt, pace) {
    const speed = (0.58 + 0.26 * sin(this.rolled * 2 + 0.8)) * max(0.3, pace);
    goal.ahead = speed * dt;
    this.rolled += goal.ahead / 0.285;
    goal.y = -0.312 + 0.012 * sin(3 * this.rolled);
    goal.turn = turned(0, 0, 0.16 * sin(this.rolled * 0.5));
  }

  // ---- The ball: thrown around by springs, and soft enough to bulge
  placeBall(goal, dt) {
    const {rig} = this,
      e = new T.Euler().setFromQuaternion(goal.turn, 'YXZ'),
      l = this.gait === 'walk' ? null : this.lean.step({x: e.x, y: e.y, z: e.z}, dt);
    if (this.gait === 'walk') this.lean.value.set(e.x, e.y, e.z);
    const falling = this.lift.velocity;
    this.lift.step(goal.y, dt);
    this.lift.velocity = max(this.lift.velocity, falling - 9.8 * dt);
    this.mixing = max(0, (this.mixing ?? 0) - dt / 0.55);
    const mixed = ease(this.mixing);
    if (mixed > 0) {
      goal.x += (this.fromX - goal.x) * mixed;
      goal.z += (this.fromZ - goal.z) * mixed;
    }
    this.x = goal.x;
    this.z = goal.z;
    const y = this.gait === 'walk' ? (this.lift.value = goal.y + ((this.fromLift ?? 0) - goal.y) * mixed) : this.lift.value;
    this.kick.step(V(), dt);
    this.spin.step(V(), dt);
    if (this.lastY !== undefined && dt > 0) {
      const v = (y - this.lastY) / dt,
        a = clamp((v - (this.lastV ?? v)) / dt, -12, 12);
      this.lastV = v;
      if (!this.held) this.squash.velocity -= a * dt * 0.55;
    }
    this.lastY = y;
    this.squash.step(0, dt);
    const tall = clamp(1 + this.squash.value, 0.8, 1.18),
      wide = 1 / Math.sqrt(tall),
      angle = this.spin.value.length();
    const shove = Q().setFromAxisAngle(angle > 1e-6 ? this.spin.value.clone().divideScalar(angle) : up, clamp(angle, 0, 0.9)),
      turn = shove
        .clone()
        .multiply(l ? turned(l.x, l.y, l.z) : goal.turn)
        .multiply(turned(this.rolled, 0, 0));
    if (this.gait === 'walk' && mixed > 0) turn.slerp(this.fromTurn, mixed);
    const {held} = this;
    this.free = {turn: turn.clone()};
    if (held) turn.slerp(held.turn, held.share);
    const hips = goal.hips ? shove.clone().multiply(goal.hips).slerp(turn, 0.45) : turn;
    this.center = this.middle
      .clone()
      .add(V(goal.x, y, goal.z))
      .add(this.kick.value);
    if (this.center.y < 0.285 && this.gait !== 'crawl') this.center.y = 0.285;
    this.free.center = this.center.clone();
    if (held) this.center.lerp(held.center, held.share);
    const id = rig.id;
    rig.turns[id.hips].copy(hips);
    rig.turns[id.belly]
      .copy(hips)
      .invert()
      .multiply(Q().slerpQuaternions(hips, turn, 0.5));
    rig.solve();
    rig.set('top', turn);
    for (const n of ['hips', 'belly', 'top', 'jaw', 'leftLid', 'rightLid', 'stem', 'leaf']) rig.sizes[id[n]].set(wide, tall, wide);
    rig.solve();
    const c = rig.spot('top').add(V(0, -0.05, 0).multiplyScalar(tall).applyQuaternion(turn));
    rig.root.add(this.center.clone().sub(c));
    rig.solve();
    this.turn = turn;
  }
  face(dt) {
    const {rig} = this,
      id = rig.id,
      t = this.age;
    this.jaw.step((this.jawGoal ?? 0.05) + 0.1 * this.stagger, dt);
    this.jawMost = (this.jawMost ?? 0.42) + ((this.stiff ? 0.15 : 0.42) - (this.jawMost ?? 0.42)) * (1 - Math.exp(-dt * 26)); // a cut right under his chin leaves the jaw less room
    rig.turns[id.jaw].setFromEuler(new T.Euler(clamp(this.jaw.value, -0.1, this.jawMost), 0.03 * sin(t * 0.9), 0.02 * sin(t * 1.7)));
    const speed =
      this.lastCenter && dt > 0 ? this.center.clone().sub(this.lastCenter).divideScalar(dt).applyQuaternion(this.turn.clone().invert()) : V();
    this.lastCenter = this.center.clone();
    this.leaf.step(V(-speed.z * 0.7 - 0.05 * sin(t * 2.1), 0, speed.x * 0.8 + speed.y * 0.5).clampLength(0, 0.8), dt);
    const l = this.leaf.value;
    rig.turns[id.stem].setFromEuler(new T.Euler(l.x * 0.4, 0, l.z * 0.4));
    rig.turns[id.leaf].setFromEuler(new T.Euler(l.x, 0.1 * sin(t * 1.4), l.z));
    rig.solve();
  }

  // ---- Arms that hang from a falling body: an elbow and a wrist that fall on their own, in the world.
  #limp(h, s, shoulder, dt) {
    const {base} = this.held,
      floor = this.held.ground,
      joint = shoulder.clone().applyMatrix4(base),
      middle = this.center.clone().applyMatrix4(base),
      long = [0.2126, 0.2108],
      d = V();
    if (!h.loose)
      h.loose = [
        [joint, long[0], h.upper],
        [null, long[1], h.fore],
      ].reduce((all, [, l, way]) => {
        const from = all.at(-1)?.at ?? joint,
          at = from.clone().addScaledVector(way.clone().transformDirection(base), l);
        all.push({at, was: at.clone()});
        return all;
      }, []);
    const n = max(1, Math.ceil(dt / 0.004)),
      step = dt / n;
    for (let i = 0; i < n; i++) {
      for (const k of h.loose) {
        d.copy(k.at)
          .sub(k.was)
          .multiplyScalar(Math.exp(-step * 2.5));
        k.was.copy(k.at);
        k.at.add(d);
        k.at.y -= 9.8 * step * step;
      }
      for (let pass = 0; pass < 5; pass++)
        h.loose.forEach((k, j) => {
          const from = j ? h.loose[0] : {at: joint};
          d.copy(k.at).sub(from.at);
          const far = d.length() || 1e-6;
          d.multiplyScalar((far - long[j]) / far);
          if (j) {
            from.at.addScaledVector(d, 0.4);
            k.at.addScaledVector(d, -0.6);
          } else k.at.sub(d);
          d.copy(k.at).sub(middle);
          const out = d.length() || 1e-6;
          if (out < 0.325) k.at.addScaledVector(d, (0.325 - out) / out);
          const low = floor(k.at.x, k.at.z) + 0.048;
          if (k.at.y < low) {
            k.at.y = low;
            k.was.lerp(k.at, 0.3);
          }
        });
    }
    const back = base.clone().invert(),
      [elbow, wrist] = h.loose.map(k => k.at.clone().applyMatrix4(back));
    return [elbow.clone().sub(shoulder), wrist.clone().sub(elbow)];
  }
  // ---- Arms: stretched out for you, the hands hanging. In a crawl they reach for the ground.
  moveArm(side, i, dt, gait, left) {
    const {rig} = this,
      h = this.arms[i],
      s = i ? -1 : 1,
      t = this.age,
      S = i ? 'Right' : 'Left',
      shoulder = rig.spot(side + 'Upper'),
      body = Q().slerpQuaternions(Q(), this.turn, gait === 'roll' ? 1 : 0.75);
    let upper,
      fore,
      palm = up.clone(),
      droop = 0.55;
    if (dt > 0) {
      const v = h.last ? shoulder.clone().sub(h.last).divideScalar(dt) : V(),
        a = h.last ? v.clone().sub(h.speed).divideScalar(dt).clampLength(0, 9) : V();
      h.speed.copy(v);
      h.last = shoulder.clone();
      h.lag.velocity.addScaledVector(a, -dt * 0.55);
      h.lag.step(V(), dt);
    }
    const lag = h.lag.value;
    if (this.held?.limp && left > 0.3) {
      [upper, fore] = this.#limp(h, s, shoulder, dt);
      droop = 0.5;
      h.blend = 0;
    } else if (gait === 'crawl' && left > 0.3) {
      const goal = h.plant.clone(),
        a = 0.2126,
        b = 0.2108 * (left < 1 ? left : 1) + 0.0;
      const way = goal
          .clone()
          .add(V(0, 0.028, -0.05))
          .sub(shoulder),
        far = clamp(way.length(), 0.06, a + b - 0.004);
      way.normalize();
      const along = (a * a - b * b + far * far) / (2 * far),
        out = Math.sqrt(max(0, a * a - along * along)),
        pole = V(s * 0.75, 0.95, -0.45),
        side0 = pole.addScaledVector(way, -pole.dot(way)).normalize(),
        elbow = shoulder.clone().addScaledVector(way, along).addScaledVector(side0, out);
      upper = elbow.clone().sub(shoulder);
      fore = shoulder.clone().addScaledVector(way, far).sub(elbow);
      droop = h.flying ? 0.4 : 0;
    } else {
      const a = this.actor,
        clip = gait === 'walk' ? V(s, 0, 0).applyQuaternion(a.joint(S + 'Shoulder')) : V(s * 0.8, 0.1, 0.3),
        clip2 = gait === 'walk' ? V(s, 0, 0).applyQuaternion(a.joint(S + 'Elbow')) : V(s * 0.5, 0.1, 0.8),
        flap = gait === 'hop' ? 0.55 * sin(2 * PI * (this.phase - 0.3)) : gait === 'roll' ? 0.3 * sin(t * 5 + s) : 0;
      upper = V(s * 0.8, (i ? -0.4 : -0.06) + flap, i ? 0.42 : 0.6)
        .applyQuaternion(body)
        .multiplyScalar(0.9)
        .addScaledVector(clip, 0.35);
      fore = V(s * (i ? 0.42 : 0.34), (i ? -0.18 : 0.16) + flap * 0.8, 0.88)
        .applyQuaternion(body)
        .multiplyScalar(0.9)
        .addScaledVector(clip2, 0.35);
      upper.addScaledVector(lag, 1.6).add(V(0, 0.05 * sin(t * 1.9 + s), 0));
      fore.addScaledVector(lag, 3.0).add(V(0.05 * sin(t * 1.3 + s * 2), 0.07 * sin(t * 2.3 + s), 0));
      droop += -lag.y * 1.8 + 0.12 * sin(t * 1.7 + s);
    }
    // After a change of gait, an arm swings over instead of jumping.
    upper.normalize();
    fore.normalize();
    h.blend = max(0, (h.blend ?? 0) - dt / 0.32);
    if (h.blend > 0 && h.fromUpper) {
      const k = ease(h.blend);
      upper.lerp(h.fromUpper, k).normalize();
      fore.lerp(h.fromFore, k).normalize();
    }
    h.upper = upper.clone();
    h.fore = fore.clone();
    rig.aim(side + 'Upper', upper, up, V(0, 1, -0.25));
    rig.aim(side + 'Fore', fore, up, up);
    const hand = fore
      .clone()
      .normalize()
      .add(V(0, -droop, 0));
    if (gait === 'crawl' && left === 1 && !h.flying && !this.held?.limp) hand.set(s * 0.15, -0.1, 1);
    rig.aim(side + 'Hand', hand, up, palm.addScaledVector(front, droop * 0.5));
    this.curl(side, i, gait === 'crawl' && !h.flying ? 0.1 : 0.3, t);
  }
  curl(side, i, base, t) {
    const {rig} = this;
    ['Point', 'Middle', 'Small', 'Thumb'].forEach((f, k) => {
      for (let j = 0; j < 3; j++) {
        const b = rig.bones[rig.id[side + f + (j + 1)]],
          u = b.to.clone().sub(b.from).normalize(),
          axis = V(0, 1, 0).cross(u).normalize(),
          a = base * [0.5, 1, 0.9][j] * (k === 3 ? 0.6 : 1) + 0.16 * sin(t * (1.1 + 0.23 * k) + k * 1.9 + i * 2.2 - j * 0.5) + 0.2 * this.stagger;
        rig.turns[b.i].setFromAxisAngle(axis, a);
      }
    });
  }

  // ---- Legs
  moveLeg(side, i, gait, left) {
    const {rig} = this,
      s = i ? -1 : 1,
      foot = this.feet[i],
      S = i ? 'Right' : 'Left',
      hip = rig.spot(side + 'Thigh');
    let ankle, facing;
    if (gait === 'walk') {
      const a = this.actor,
        g = this.ankleGoal(side);
      ankle = V(s * 0.02 + g.x * size * 1.12 + s * 0.018, (g.y - this.low) * size * 1.35 + 0.066, (g.z - a.root.z) * size);
      const toe = human.toe.clone().applyQuaternion(a.joint(S + 'Ankle'));
      foot.pitch = Math.asin(clamp(((-0.097 / 0.2147) * 0 - (toe.y + 0.097)) / 0.2147, -1, 1));
      const yaw = Math.atan2(toe.x, toe.z);
      facing = turned(foot.pitch * 0.9, yaw * 0.7 + s * 0.08, 0);
      foot.at.copy(ankle);
    } else if (gait === 'hop' && left === 1) {
      ankle = foot.at.clone();
      if (foot.start) ankle.lerp(foot.start, ease(this.mixing ?? 0));
      facing = turned(foot.pitch, s * 0.1, 0);
    }
    if (!ankle || left < 1) {
      const wag = 0.25 * sin(this.age * 7 + s),
        way = V(s * 0.45, gait === 'hop' ? -0.75 : -0.12, (gait === 'hop' ? 0.2 : -0.9) + wag).applyQuaternion(this.turn);
      rig.aim(side + 'Thigh', way, front, V(0, 0.3, 1).applyQuaternion(this.turn));
      rig.aim(side + 'Shin', way, front, V(0, 0.3, 1).applyQuaternion(this.turn));
      return;
    }
    for (let k = 0; k < 2; k++) {
      const a = 0.1569,
        b = 0.1393,
        way = ankle.clone().sub(hip),
        far = clamp(way.length(), 0.08, a + b - 0.0015);
      way.normalize();
      const along = (a * a - b * b + far * far) / (2 * far),
        out = Math.sqrt(max(0, a * a - along * along)),
        pole = V(s * 0.22, 0, 1),
        side0 = pole.clone().addScaledVector(way, -pole.dot(way)).normalize(),
        knee = hip.clone().addScaledVector(way, along).addScaledVector(side0, out),
        end = hip.clone().addScaledVector(way, far);
      rig.aim(side + 'Thigh', knee.clone().sub(hip), front, side0);
      rig.aim(side + 'Shin', end.clone().sub(knee), front, side0);
      rig.set(side + 'Foot', facing);
      const low = min(rig.spot(side + 'LongToe').y - 0.03, rig.spot(side + 'Foot').y - 0.072);
      if (low >= 0) break;
      ankle.y -= low;
    }
    const bend = clamp(foot.pitch, 0, 0.9);
    for (const t of ['BigToe', 'LongToe', 'SmallToe']) rig.turns[rig.id[side + t]].setFromEuler(new T.Euler(-bend * 0.9, 0, 0));
    rig.solve(rig.id[side + 'Foot']);
  }
}
