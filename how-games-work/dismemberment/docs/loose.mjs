// Physics for what comes off him: limbs that bend at their joints, and chips that tumble.
import * as T from 'three';
import {ground} from './forest.mjs';
import {genBonePicture, writeBones} from './rig.mjs';

const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z),
  one = V(1, 1, 1),
  A = new T.Matrix4(),
  B = new T.Matrix4();

// A stiff lump: a few points that fall on their own and are then pulled back into shape.
// After Müller and others, "Meshless Deformations Based on Shape Matching", 2005.
export class Lump {
  constructor(rest, M, velocity, spin, round = 0.004) {
    this.rest = rest;
    this.round = round;
    this.middle = rest.reduce((s, p) => s.add(p), V()).divideScalar(rest.length);
    this.p = rest.map(p => p.clone().applyMatrix4(M));
    this.turn = new T.Quaternion().setFromRotationMatrix(new T.Matrix4().extractRotation(M));
    this.matrix = M.clone();
    this.still = 0;
    const c = this.middle.clone().applyMatrix4(M);
    this.v = this.p.map(p => velocity.clone().add(spin.clone().cross(p.clone().sub(c))));
    this.arms = rest.map(p => p.clone().sub(this.middle));
    this.landed = false;
  }
  step(dt) {
    if (this.still > 0.5) return;
    const n = Math.max(1, Math.ceil(dt / 0.004)),
      h = dt / n,
      was = this.p.map(() => V()),
      c = V(),
      g = V(),
      w = V();
    let fast = 0;
    for (let s = 0; s < n; s++) {
      this.p.forEach((p, i) => {
        was[i].copy(p);
        this.v[i].y -= 9.8 * h;
        p.addScaledVector(this.v[i], h);
        p.y = Math.max(p.y, ground(p.x, p.z) + this.round);
      });
      c.set(0, 0, 0);
      for (const p of this.p) c.add(p);
      c.divideScalar(this.p.length);
      for (let k = 0; k < 3; k++) {
        w.set(0, 0, 0);
        let d = 1e-9;
        this.arms.forEach((a, i) => {
          g.copy(a).applyQuaternion(this.turn);
          const x = this.p[i].clone().sub(c);
          d += g.dot(x);
          w.add(g.cross(x));
        });
        w.divideScalar(Math.abs(d));
        const l = w.length();
        if (l < 1e-6) break;
        this.turn.premultiply(new T.Quaternion().setFromAxisAngle(w.divideScalar(l), l)).normalize();
      }
      this.p.forEach((p, i) => {
        const low = p.y <= ground(p.x, p.z) + this.round + 0.0008,
          fell = this.v[i].y;
        p.copy(this.arms[i]).applyQuaternion(this.turn).add(c);
        this.v[i].copy(p).sub(was[i]).divideScalar(h);
        if (low) {
          if (fell < -0.8) {
            this.v[i].y = Math.max(this.v[i].y, -fell * 0.28);
            this.landed = true;
          }
          const f = Math.exp(-h * 22);
          this.v[i].x *= f;
          this.v[i].z *= f;
        }
        this.v[i].multiplyScalar(1 - 0.4 * h);
      });
    }
    for (const v of this.v) fast = Math.max(fast, v.length());
    this.still = fast < 0.05 ? this.still + dt : 0;
    this.matrix.compose(c, this.turn, one).multiply(A.makeTranslation(-this.middle.x, -this.middle.y, -this.middle.z));
  }
  push(v) {
    this.still = 0;
    this.v.forEach((q, i) =>
      q.add(v).add(V(Math.sin(i * 7.3 + v.x * 90), Math.sin(i * 3.1 + v.z * 70), Math.sin(i * 5.7 + v.y * 80)).multiplyScalar(v.length() * 0.3)),
    );
  }
}

// A loose arm or leg: a chain of joints with a bone between each two.
export class Chain {
  // `joints`: [{at, r, bones}] from the cut to the tip; `bones` ride on the link that starts there.
  constructor(joints, matrices, velocity, spin) {
    this.matrices = matrices.map(m => m.clone());
    this.base = matrices.map(m => m.clone());
    this.picture = genBonePicture(matrices.length);
    const mid = joints.reduce((s, j) => s.add(j.at), V()).divideScalar(joints.length);
    this.nodes = joints.map(j => ({p: j.at.clone(), r: j.r, v: velocity.clone().add(spin.clone().cross(j.at.clone().sub(mid)))}));
    this.links = joints.slice(1).map((j, i) => {
      const a = this.nodes[i],
        b = this.nodes[i + 1],
        d = b.p.clone().sub(a.p);
      return {a, b, long: d.length(), way: d.normalize(), turn: new T.Quaternion(), start: a.p.clone(), bones: joints[i].bones};
    });
    {
      const taken = new Set(this.links.flatMap(l => l.bones));
      matrices.forEach((m, i) => {
        if (!taken.has(i)) this.links[0].bones.push(i);
      });
    } // skin near the cut also leans on bones that stayed behind
    this.bends = this.nodes.slice(2).map((b, i) => {
      const a = this.nodes[i],
        d = a.p.distanceTo(b.p);
      return {a, b, low: d * 0.7, high: d * 1.03};
    });
    this.landed = false;
    this.age = 0;
  }
  // `balls`: round things it can't pass through, such as his body and his feet
  step(dt, balls = []) {
    this.age += dt;
    const n = Math.max(1, Math.ceil(dt / 0.003)),
      h = dt / n,
      was = this.nodes.map(() => V()),
      d = V();
    for (let s = 0; s < n; s++) {
      this.nodes.forEach((k, i) => {
        was[i].copy(k.p);
        k.v.y -= 9.8 * h;
        k.p.addScaledVector(k.v, h);
      });
      for (let r = 0; r < 7; r++) {
        for (const l of this.links) {
          d.copy(l.b.p).sub(l.a.p);
          const e = d.length() || 1e-6;
          d.multiplyScalar((e - l.long) / e / 2);
          l.a.p.add(d);
          l.b.p.sub(d);
        }
        for (const l of this.bends) {
          d.copy(l.b.p).sub(l.a.p);
          const e = d.length() || 1e-6,
            w = Math.min(l.high, Math.max(l.low, e));
          if (w !== e) {
            d.multiplyScalar(((e - w) / e / 2) * 0.6);
            l.a.p.add(d);
            l.b.p.sub(d);
          }
        }
        for (const k of this.nodes) {
          if (this.age > 0.12)
            for (const b of balls) {
              d.copy(k.p).sub(b.at);
              const l = d.length() || 1e-6,
                e = b.r + k.r * 0.7 - l;
              if (e > 0) k.p.addScaledVector(d, Math.min(e, 0.004) / l);
            }
          k.p.y = Math.max(k.p.y, ground(k.p.x, k.p.z) + k.r);
        }
      }
      this.nodes.forEach((k, i) => {
        const fell = k.v.y;
        k.v.copy(k.p).sub(was[i]).divideScalar(h);
        if (k.p.y <= ground(k.p.x, k.p.z) + k.r + 0.0006) {
          if (fell < -0.9) {
            k.v.y = Math.min(1.1, -fell * 0.24);
            this.landed = true;
          }
          const f = Math.exp(-h * 14);
          k.v.x *= f;
          k.v.z *= f;
        }
        k.v.multiplyScalar(1 - 0.5 * h);
      });
    }
    for (const l of this.links) {
      d.copy(l.b.p).sub(l.a.p).normalize();
      l.turn.premultiply(new T.Quaternion().setFromUnitVectors(l.way, d));
      l.way.copy(d);
      const roll = V(0, 1, 0).cross(l.a.v.clone().add(l.b.v).multiplyScalar(0.5)).dot(d);
      if (l.a.p.y < ground(l.a.p.x, l.a.p.z) + l.a.r + 0.004) l.turn.premultiply(new T.Quaternion().setFromAxisAngle(d, (roll / l.a.r) * dt * 0.7));
      A.compose(l.a.p, l.turn, one).multiply(B.makeTranslation(-l.start.x, -l.start.y, -l.start.z));
      for (const i of l.bones) this.matrices[i].multiplyMatrices(A, this.base[i]);
    }
  }
  // Before physics takes over, a piece just hangs in the air where it broke off.
  hang(matrices, off, joints = []) {
    this.matrices.forEach((m, i) => m.copy(matrices[i]).premultiply(A.makeTranslation(off.x, off.y, off.z)));
    joints.forEach(({at}, i) => this.nodes[i]?.p.copy(at).add(off)); // where shots look for it
  }
  push(v, at) {
    for (const k of this.nodes) k.v.addScaledVector(v, 1.2 / (1 + 40 * k.p.distanceToSquared(at)));
  }
  upload() {
    writeBones(this.picture, this.matrices);
  }
}

// Moves a pose toward another one, for pieces that fly home. It turns about `pivot`, a resting point on the piece, so nothing stretches on the way.
const p0 = V(),
  p1 = V(),
  q0 = new T.Quaternion(),
  q1 = new T.Quaternion(),
  s0 = V(),
  s1 = V();
export function toward(M, goal, k, pivot, arc = 0) {
  const from = pivot.clone().applyMatrix4(M),
    to = pivot.clone().applyMatrix4(goal);
  M.decompose(p0, q0, s0);
  goal.decompose(p1, q1, s1);
  return M.compose(from.lerp(to, k).add(V(0, arc, 0)), q0.slerp(q1, k), s0.lerp(s1, k)).multiply(A.makeTranslation(-pivot.x, -pivot.y, -pivot.z));
}
