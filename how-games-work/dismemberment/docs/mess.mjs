import * as T from 'three';
import {Bits} from './bits.mjs';
import {ground} from './forest.mjs';
import {Juice} from './juice.mjs';
import {Liquid} from './liquid.mjs';
import {Strands} from './strands.mjs';

// All the juice one orange loses: drops and ropes in the air, strands that stretch
// between two torn ends, stumps that pour, puddles on the ground, and the loose juice
// sacs and seeds that come along.
const {exp, random} = Math,
  V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);

export class Mess {
  // `corners`: how many small round things have, up to 1
  constructor(orange, phone, corners = 1) {
    this.orange = orange;
    this.liquid = new Liquid(corners < 1);
    this.juice = new Juice();
    this.strands = new Strands();
    this.bits = new Bits(orange.shared, orange.group, phone, corners);
    this.much = phone ? 0.6 : 1;
    this.on = orange.on;
    this.pours = [];
  }

  clear() {
    this.juice.clear();
    this.settle();
  }
  // Everything in the air and on the ground stays, but nothing new comes out.
  settle() {
    this.strands.all = [];
    this.pours = [];
    this.bits.clear();
  }

  // One shot into peel or pulp. `out` points away from the skin, `way` is where the ball was going.
  hit(at, out, way, deep, size = 1) {
    const {juice, bits, much} = this,
      spray = out
        .clone()
        .multiplyScalar(1.5)
        .addScaledVector(way, -0.5)
        .add(V(0, 0.8, 0)),
      k = size * much * (deep ? 1.3 : 0.8);
    if (this.on.cracks) {
      bits.throwSacks(at, spray.clone().normalize(), deep ? 9 * size : 3 * size, 1.5);
      if (deep && size > 0.7) bits.throwPip(at, spray.clone().normalize());
    }
    if (!this.on.splatter) return;
    juice.splash(at, spray, {count: 110 * k, ropes: Math.round(18 * k), spread: 1.3, size: 0.0082});
    juice.splash(at, way.clone().multiplyScalar(1.4), {count: 18 * k, spread: 0.9, size: 0.007});
  }

  // An arm, a leg or a finger comes off. `near` and `far` carry a resting point to where it is on either side.
  sever({at, out, way, radius, ends, near, far, both}) {
    const {juice, bits, much} = this,
      size = Math.min(1, radius / 0.05),
      push = way.clone().clampLength(0, 2.3);
    this.stick(ends, near, far, Math.round(9 * size + 2), 0.0065 + 0.009 * size, 0.24, 0.66);
    if (this.on.cracks) bits.throwSacks(at, out, 10 * size, 1.4);
    if (!this.on.splatter) return;
    juice.splash(at, out.clone().multiplyScalar(1.1).add(push), {
      count: 170 * size * much,
      ropes: Math.round(17 * size * much),
      spread: 1.25,
      size: 0.0088 * (0.6 + 0.4 * size),
      around: radius * 0.7,
    });
    if (size > 0.5) juice.crown(at, out, radius * 0.92, push.clone().multiplyScalar(0.3));
    this.pours.push({at: ends[0], out: both, where: near, side: 1, size, age: 0}, {at: ends[0], out: both, where: far, side: -1, size, age: 0});
  }

  // The blade passes one spot on the rim of the cut. `share`: how far it has come, 0 to 1. Most juice leaves where the blade leaves.
  // Gives the sheet it threw, for the next spot to hang on to.
  sweep(at, out, way, normal, share, beside) {
    if (!this.on.splatter) return null;
    const sheet = this.juice.sheet(at, out, way, normal, (0.75 + 1.6 * share ** 3) * this.much, beside);
    if (random() < 0.5) this.bits.throwSacks(at, way.clone().addScaledVector(out, 0.6).normalize(), 1, 1.8);
    return sheet;
  }
  // The two halves come apart: strands stretch between them, and juice runs over both rims.
  part({rim, o, a, near, far}) {
    const inner = rim.flatMap((p, i) => [0.35, 0.62, 0.86].map(k => o.clone().lerp(p, k * (0.9 + 0.1 * Math.sin(i * 5))))),
      {pours} = this;
    this.stick(inner.sort(() => random() - 0.5).slice(0, 40), near, far, 40, 0.013, 0.22, 0.75);
    pours.push(
      {spots: inner, out: a.clone().negate(), where: near, side: 1, size: 1.6, age: 0, slow: 0.12},
      {spots: rim, from: o, where: far, side: 1, size: 1.5, age: 0, slow: 0.22},
    );
    this.bits.throwPip(o.clone().applyMatrix4(near()), V(0, 1, 0));
  }
  // What is left of him flies apart around `at`. `share`: how much of him that is
  burst(at, way, share = 1) {
    const {juice, bits} = this,
      much = this.much * (0.35 + 0.65 * share);
    this.strands.all = []; // nothing is left for them to hang on to
    this.pours = [];
    if (this.on.cracks) {
      bits.throwSacks(at, V(0, 1, 0), 40 + 80 * share, 1.4);
      for (let i = 0; i < 14 * share; i++) bits.throwPip(at, V(random() - 0.5, random(), random() - 0.5).normalize());
    }
    if (!this.on.splatter) return;
    for (let i = 0; i < 34 * much; i++) {
      const y = 1 - (2 * (i + 0.5)) / (34 * much),
        r = Math.sqrt(1 - y * y),
        out = V(Math.cos(i * 2.39996) * r, y, Math.sin(i * 2.39996) * r);
      juice.splash(
        at.clone().addScaledVector(out, 0.16),
        out
          .clone()
          .multiplyScalar(1.6 + 2.2 * random())
          .addScaledVector(way, 0.5)
          .add(V(0, 0.8, 0)),
        {count: 22, ropes: 3, spread: 0.75, size: 0.0078, around: 0.07},
      );
    }
  }
  // Something heavy and wet hits the ground at `at`.
  thud(at, hard) {
    if (!this.on.splatter) return;
    const {juice, bits, much} = this;
    for (let i = 0; i < 14 * much; i++) {
      const angle = random() * 6.283,
        out = V(Math.cos(angle), 0.3 + 0.35 * random(), Math.sin(angle));
      juice.splash(at.clone().addScaledVector(out, 0.05), out.multiplyScalar(0.7 + 1.5 * hard), {
        count: 5,
        ropes: random() < 0.5 ? 1 : 0,
        spread: 0.25,
        size: 0.0065,
        around: 0.03,
      });
    }
    for (let i = 0; i < 9; i++) juice.smear(at.x + (random() - 0.5) * 0.22, at.z + (random() - 0.5) * 0.22, 0.03 + 0.06 * random(), 0.5);
    bits.throwSacks(at, V(0, 1, 0), 7 * hard, 1.0);
  }

  // Strands of goo between two pieces. `ends` are resting points on the cut.
  stick(ends, near, far, count, thick, low, high) {
    if (!this.on.strands) return;
    for (let i = 0; i < count; i++) {
      const point = ends[i % ends.length],
        end = to => target => {
          const place = to();
          return place && target.copy(point).applyMatrix4(place);
        };
      this.strands.add(end(near), end(far), {thick: thick * (0.45 + 0.75 * random()), limit: low + (high - low) * random()});
    }
  }

  step(dt) {
    const {juice, strands, bits, orange} = this;
    // Stumps pour for a moment, then dribble.
    this.pours = this.pours.filter(pour => {
      pour.age += dt;
      if (!this.on.splatter) return pour.age < 20;
      const {where, side, size, age, wide = 0.03, fast = 1, slow} = pour,
        rate = 85 * size * exp(-age * 2.8) + (age < 14 ? 4 : 0),
        place = where();
      if (!place) return false;
      if (slow) {
        // it runs over a rim, or drips off a cut
        for (let due = rate * dt; due > random(); due--) {
          const at = pour.spots[Math.floor(random() * pour.spots.length)],
            out = pour.from ? at.clone().sub(pour.from).normalize() : pour.out.clone();
          juice.splash(at.clone().applyMatrix4(place), out.transformDirection(place).multiplyScalar(slow), {
            count: 1,
            spread: 0.06,
            size: 0.0085,
            around: 0.004,
          });
        }
        return age < 20;
      }
      if (random() < rate * dt)
        juice.splash(
          pour.at.clone().applyMatrix4(place),
          pour.out
            .clone()
            .multiplyScalar(side)
            .transformDirection(place)
            .multiplyScalar(0.25 + 1.5 * fast * exp(-age * 2.2)),
          {count: rate > 20 ? 3 : 1, ropes: fast > 1 && rate > 120 ? 1 : 0, spread: 0.28, size: 0.0076, around: wide},
        );
      return age < 20;
    });
    // Wounds on the ball drip, and a crawl leaves a trail.
    if (this.on.splatter && orange.walker.gait === 'crawl' && random() < dt * 26)
      juice.smear(orange.place.x + (random() - 0.5) * 0.22, orange.place.z + (random() - 0.5) * 0.22, 0.03 + 0.05 * random(), 0.22);
    strands.step(dt, (at, velocity, size) => this.on.splatter && juice.splash(at, velocity, {count: 1, spread: 0.05, size, around: 0}));
    juice.step(dt);
    bits.step(dt);
  }

  draw(renderer) {
    const {liquid, juice, strands} = this;
    juice.paint(renderer);
    liquid.start();
    juice.fill(liquid);
    strands.fill(liquid);
    liquid.finish();
  }
}
