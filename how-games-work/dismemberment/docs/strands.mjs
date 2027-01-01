import * as T from 'three';
import {ground} from './forest.mjs';

// Sticky strands between a stump and the limb that just left it. A strand keeps its
// volume, so it thins as it stretches. Past its limit it snaps, and both ends
// spring back and hang there, dripping.

const nodes = 15,
  neck = 7,
  most = 44;

export class Strands {
  constructor() {
    this.random = Math.random;
    this.all = [];
  }

  // `from` and `to` are functions that say where each end is right now.
  add(from, to, {thick = 0.008, limit = 0.4} = {}) {
    const a = from(new T.Vector3()),
      b = to(new T.Vector3());
    const at = Array.from({length: nodes}, (_, i) => a.clone().lerp(b, i / (nodes - 1)));
    this.all.push({from, to, at, was: at.map(p => p.clone()), thick, limit, snapped: false, tail: 0, age: 0, drip: 0.2 + this.random() * 1.4});
    if (this.all.length > most) this.all.shift();
  }

  // Calls `onDrip(point, velocity, size)` when one snaps, and when a drop falls off.
  step(dt, onDrip) {
    this.all = this.all.filter(strand => {
      const {at, was, snapped} = strand,
        last = nodes - 1;
      strand.age += dt;
      if (!strand.from(at[0]) || !strand.to(at[last])) return false; // an end is gone
      const length = at[0].distanceTo(at[last]);
      if (!snapped && length > strand.limit) {
        Object.assign(strand, {snapped: true, tail: length / 2, age: 0});
        onDrip(at[neck].clone(), at[neck].clone().sub(was[neck]).divideScalar(dt).multiplyScalar(0.4), strand.thick * 0.8);
      }
      if (snapped) {
        strand.tail += (0.03 + strand.limit * 0.1 - strand.tail) * (1 - Math.exp(-dt * 9));
        strand.drip -= dt;
        if (strand.drip < 0 && strand.age < 7) {
          strand.drip = 0.5 + this.random() * 2.2;
          for (const i of [neck - 1, neck + 1]) if (this.random() < 0.6) onDrip(at[i].clone(), new T.Vector3(), strand.thick * 0.55);
        }
      }
      const link = snapped ? strand.tail / neck : (length * 1.035) / last;
      for (let i = 1; i < last; i++) {
        moved
          .copy(at[i])
          .sub(was[i])
          .multiplyScalar(Math.exp(-dt * (snapped ? 5 : 9)));
        was[i].copy(at[i]);
        at[i].add(moved);
        at[i].y = Math.max(at[i].y - 9.8 * dt * dt, ground(at[i].x, at[i].z) + 0.004);
      }
      for (let pass = 0; pass < 14; pass++)
        for (let i = 0; i < last; i++) {
          // Once snapped, the two halves no longer pull on each other.
          if (snapped && i === neck) continue;
          const gap = moved.copy(at[i + 1]).sub(at[i]),
            size = gap.length() || 1e-6,
            a = i === 0,
            b = i + 1 === last;
          gap.multiplyScalar((size - link) / size / (a || b ? 1 : 2));
          if (!a) at[i].add(gap);
          if (!b) at[i + 1].sub(gap);
        }
      // Gone once dried up, or once both ends are back together.
      return strand.age < 9 && !(strand.age > 0.25 && length < 0.008);
    });
  }

  // Hand the liquid a chain of stretched balls, thick where a strand sticks and thin in
  // the middle. A broken tip gathers a bead.
  fill(liquid) {
    for (const {at, thick, limit, snapped, age} of this.all) {
      const length = at[0].distanceTo(at[nodes - 1]),
        strain = Math.min(1, length / limit),
        thin = Math.sqrt(0.05 / Math.max(0.05, length));
      for (let i = 0; i < nodes - 1; i++) {
        if (snapped && i === neck) continue;
        const way = moved.copy(at[i + 1]).sub(at[i]),
          link = way.length(),
          pieces = 3;
        for (let part = 0; part < pieces; part++) {
          const place = i + (part + 0.5) / pieces,
            t = Math.min(place, nodes - 1 - place) / neck; // 0 where it sticks, 1 at the neck
          let radius = snapped
            ? thick * Math.max(0, 1 - age / 9) * (0.32 + 0.35 * (1 - t) ** 3 + 0.42 * Math.exp(-(((t - 0.9) / 0.14) ** 2)))
            : thick * thin * (1 + 1.2 * (1 - t) ** 3 - 0.55 * strain ** 2 * t ** 1.5);
          if (!snapped) radius = Math.max(radius, 0.0014); // thinner than that, it would flicker
          liquid.add(spot.copy(at[i]).lerp(at[i + 1], (part + 0.5) / pieces), radius, way, Math.max(1, (link / pieces / radius) * 1.3));
        }
      }
    }
  }
}
const moved = new T.Vector3(),
  spot = new T.Vector3();
