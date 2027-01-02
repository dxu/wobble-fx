import * as T from 'three';
import {genInsideBox, genPeel} from './body.mjs';
import {ground} from './forest.mjs';
import {toward} from './loose.mjs';
import {copyPiece, genPieceUniforms} from './piece.mjs';
import {Rig, writeBones} from './rig.mjs';
import {Tumble} from './tumble.mjs';
import {Walker} from './walk.mjs';

// One clean cut through his belly, which is what a level swipe does. (The breakdown uses slices.mjs, for several cuts at once.)
// What follows:
//   held     for a moment nothing moves. Juice wells up along the cut
//   falling  the top slides off, topples and lands, with limp arms
//   rising   he heaves himself upright, in two tries
//   free     he drags himself along, while his legs run around without him
const {min, max, sin, cos, PI, exp, atan2, random} = Math,
  V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z),
  clamp = T.MathUtils.clamp,
  up = V(0, 1, 0),
  heart = V(0, 0.6, 0);
const ease = t => {
  t = clamp(t, 0, 1);
  return t * t * (3 - 2 * t);
};
const hold = 0.15,
  sweep = 0.1,
  rise = 1.3;

export class Halves {
  // The cut goes through `o`, and `a` points up out of it, both in the resting pose. `way`: where the blade was going.
  constructor(orange, {o, a}, way) {
    Object.assign(this, {orange, o, a, way: way.clone().normalize(), stage: 'held', time: 0, wept: 0});
    const across = V(0.31, 0.52, 0.79).cross(a).normalize(),
      over = a.clone().cross(across);
    const spoke = (angle, from = o) => {
      const out = across.clone().multiplyScalar(cos(angle)).addScaledVector(over, sin(angle)),
        p = from.clone().addScaledVector(out, 0.2);
      while (orange.depthAt(p) > 0) p.addScaledVector(out, 0.003);
      return p;
    };
    this.rim = Array.from({length: 32}, (_, i) => spoke((i / 32) * 2 * PI));

    // Points all over the top: its flat side, and the skin above it.
    const flat = [
      [0.15, 6],
      [0.45, 10],
      [0.75, 14],
    ].flatMap(([share, n]) => Array.from({length: n}, (_, i) => o.clone().lerp(this.rim[Math.floor((i / n) * 32)], share)));
    const skin = Array.from({length: 90}, (_, i) => {
      const y = 1 - (2 * (i + 0.5)) / 90,
        r = Math.sqrt(1 - y * y);
      return V(cos(i * 2.39996) * r, y, sin(i * 2.39996) * r);
    }).map(d => {
      const p = heart.clone().addScaledVector(d, 0.2);
      while (orange.depthAt(p) > 0 && p.distanceTo(heart) < 0.33) p.addScaledVector(d, 0.003);
      return p;
    });
    this.points = [...this.rim, ...flat, ...skin.filter(p => p.clone().sub(o).dot(a) > 0.01)];
    this.legs = this.#genLegs();
    orange.walker.stiff = true;
    this.pace = orange.walker.hurry ?? 1;
    orange.walker.hurry = 0;
  }

  // The lower half is a second one of him, with everything above the cut left out.
  #genLegs() {
    const {orange, o, a} = this,
      {scene, shared, stumps, cuts} = orange,
      low = copyPiece(orange.own, genPieceUniforms());
    // What is missing from his lower half now stays the way it is.
    if (orange.own.crumbled.value) {
      const {crumbled, goneMap, goneAt} = orange.own;
      low.crumbled.value = crumbled.value;
      low.goneAt.value.copy(goneAt.value);
      low.goneMap.value = goneMap.value.clone();
      low.goneMap.value.source = new T.Source({...goneMap.value.image, data: goneMap.value.image.data.slice()});
      low.goneMap.value.needsUpdate = true;
    } // a clone would share its numbers
    for (const [own, kept] of [
      [orange.own, 1],
      [low, -1],
    ]) {
      own.kept.value = kept;
      own.beltAt.value.set(o.x, o.y, o.z, 0);
      own.beltWay.value.set(a.x, a.y, a.z, 0);
      own.beltRag.value = 0;
    }
    const rig = new Rig(orange.rig.bones.map(b => ({...b, from: b.from.toArray(), to: b.to.toArray()}))),
      walker = new Walker(rig, orange.actor);
    walker.follow(orange.walker);
    Object.assign(walker, {stiff: true, hurry: 0});
    rig.matrices.forEach((m, i) => m.copy(orange.rig.matrices[i]));
    rig.upload();
    const peel = genPeel(orange.geometry, {...shared, bones: {value: rig.picture}}, orange.sheets, low),
      box = (site, size, own, part, limb = 0) => genInsideBox(orange.frame(site), size, shared, own, {part, limb});
    const stump = box({o, a}, V(0.3, 0.3, 0.022), orange.own, 0),
      end = box({o, a}, V(0.3, 0.3, 0.022), low, 0),
      ends = [end];
    stump.userData.bone = end.userData.bone = rig.id.top;
    stumps.belt = stump;
    this.insides = [stump, end];
    for (const k of [3, 4])
      if (stumps[k]) {
        // a leg he had already lost
        const cut = cuts[k],
          e = box(cut, V(cut.r, cut.r, 0.052), low, orange.partOf[cut.bone], k);
        e.userData.bone = cut.bone;
        ends.push(e);
        scene.remove(stumps[k]);
        delete stumps[k];
      }
    const legs = {
      rig,
      walker,
      own: low,
      meshes: [peel.mesh, peel.deep, peel.hollow, ...ends],
      deep: peel.deep,
      hollow: peel.hollow,
      ends,
      place: orange.base.clone(),
      back: orange.back.clone(),
      x: orange.place.x,
      z: orange.place.z,
      heading: orange.heading,
      age: 0,
      limbs: [3, 4].map(k => (cuts[k] ? 0.4 : 1)),
    };
    scene.add(...legs.meshes, stump);
    return legs;
  }

  // What his walk needs to know: for a moment he still stands on his own legs.
  get stands() {
    return this.stage === 'held';
  }

  step(dt) {
    const {orange, legs} = this;
    this.time += dt;
    this.insides.forEach((inside, i) => {
      inside.visible = orange.on.cap && this.stage !== 'held' && !(orange.burst && !i);
    }); // until the halves part, there is nothing to see
    legs.hollow.visible = !orange.on.cap;
    for (const own of [orange.own, legs.own]) {
      own.beltAt.value.w = ease(this.time / hold);
      own.beltWay.value.w = this.time;
    }
    if (orange.home) {
      this.#goHome(dt);
      this.#stepLegs(dt);
      return;
    }
    this.#spill(dt);
    if (this.stage === 'held' && this.time > hold) this.#letGo();
    else if (this.stage === 'falling') this.#fall(dt);
    else if (this.stage === 'rising') this.#rise(dt);
    this.#stepLegs(dt);
  }

  // ---- The top ---------------------------------------------------------------------
  #letGo() {
    const {orange, way, a, legs, points} = this,
      M = orange.rig.matrices[orange.rig.id.top],
      normal = a.clone().transformDirection(M),
      slope = up.clone().addScaledVector(normal, -normal.y).negate(),
      forward = V(sin(orange.heading), 0, cos(orange.heading));
    slope.lengthSq() > 1e-5 ? slope.normalize() : slope.copy(forward);
    this.stage = 'falling';
    this.fall = new Tumble({
      points,
      middle: V(0, 0.625, 0.005),
      size: 0.27,
      matrix: M,
      velocity: slope.clone().multiplyScalar(0.5).addScaledVector(way, 0.3).addScaledVector(normal, 0.1),
      whirl: up.clone().multiplyScalar(way.dot(V(forward.z, 0, -forward.x)) * 0.8),
    });
    orange.walker.held = {center: V(), turn: new T.Quaternion(), share: 1, limp: true, base: orange.base, ground};
    this.#carry();
    // The legs feel the weight leave.
    legs.walker.kick.velocity.add(V(0, -0.55, -0.45));
    legs.walker.spin.velocity.x -= 1.6;
    orange.mess.part({
      rim: this.rim,
      o: this.o,
      a,
      near: () => (orange.halves === this && !orange.home ? orange.rig.matrices[orange.rig.id.top] : null),
      far: () => (orange.halves === this && !orange.home ? legs.rig.matrices[legs.rig.id.top] : null),
    });
  }
  #fall(dt) {
    const {fall, orange, legs, o, a} = this,
      M = legs.rig.matrices[legs.rig.id.top],
      back = M.clone().invert(),
      normal = a.clone().transformDirection(M),
      x = V(),
      joints = ['leftShin', 'rightShin', 'leftFoot', 'rightFoot'].map(n => ({at: legs.rig.where(n), r: 0.068}));
    fall.step(dt, [
      p => ({deep: ground(p.x, p.z) + 0.002 - p.y, out: up, grip: 0.75}),
      p => {
        // the half he slides off: flat and slippery on top, round below
        const above = x.copy(p).applyMatrix4(back).sub(o).dot(a),
          far = x.add(o).distanceTo(heart);
        if (above >= 0 || far > 0.285) return null;
        return -above < 0.285 - far + 0.03
          ? {deep: -above, out: normal, grip: 0.035}
          : {deep: 0.285 - far, out: x.sub(heart).transformDirection(M).clone(), grip: 0.25};
      },
      p => {
        for (const {at, r} of joints) {
          const far = p.distanceTo(at);
          if (far < r) return {deep: r - far, out: p.clone().sub(at).divideScalar(far), grip: 0.2};
        }
        return null;
      },
    ]);
    if (fall.bump > 0.9 && this.time - (this.thud ?? -1) > 0.12) this.#land(fall.bump);
    this.#carry();
    if (fall.calm > 0.2 || fall.age > 2.4) this.#startRise();
  }
  // It lands like a wet, heavy fruit: juice shoots out from under it, and it bulges.
  #land(speed) {
    const {orange, fall, points} = this,
      {walker, mess, face} = orange,
      low = points.map(p => fall.spot(p)).reduce((a, b) => (b.y - ground(b.x, b.z) < a.y - ground(a.x, a.z) ? b : a));
    this.thud = this.time;
    walker.squash.velocity -= speed * 2.0;
    walker.jaw.velocity += speed * 2.2;
    walker.leaf.velocity.x += speed * 5;
    if (low.y < ground(low.x, low.z) + 0.03) mess.thud(low, min(1, speed / 2.6));
    if (face.mood.since > 0.4 && speed > 1.2) face.feel('hurt', low);
  }
  // Hands the fall's pose to his skeleton, which works where he stands.
  #carry() {
    const {orange, fall} = this,
      {held} = orange.walker;
    held.center.copy(fall.spot(heart)).applyMatrix4(orange.back);
    held.turn.setFromAxisAngle(up, -orange.heading).multiply(fall.turn);
  }

  #startRise() {
    const {orange, fall} = this,
      {walker, place} = orange,
      {held} = walker,
      at = fall.spot(heart);
    this.stage = 'rising';
    this.risen = 0;
    // From here on he stands where he fell.
    place.x = at.x;
    place.z = at.z;
    orange.stand();
    this.#carry();
    held.base = orange.base;
    held.limp = false;
    this.from = held.turn.clone();
    walker.arms.forEach((arm, i) => {
      const s = i ? -1 : 1;
      Object.assign(arm, {loose: null, flying: false, blend: 1, fromUpper: arm.upper.clone(), fromFore: arm.fore.clone()});
      arm.plant.set(s * 0.3, 0.03, 0.16);
    });
    orange.face.feel('strain');
  }
  #rise(dt) {
    const {orange, from, points} = this,
      {walker} = orange,
      {held, free} = walker;
    this.risen += dt;
    // One heave that falls back, and then the one that works.
    const u = this.risen / rise,
      done = ease((u - 0.42) / 0.58),
      k = done + (1 - done) * 0.26 * sin(PI * clamp(u / 0.46, 0, 1)) ** 2;
    held.turn.copy(from).slerp(free.turn, k);
    let low = 9;
    const floor = ground(orange.place.x, orange.place.z),
      p = V();
    for (const point of points) low = min(low, p.copy(point).sub(heart).applyQuaternion(held.turn).y);
    held.center.lerpVectors(V(0, -low - (floor - orange.place.y), 0), V(free.center.x, max(free.center.y, -low), free.center.z), done);
    if (u < 1) return;
    this.stage = 'free';
    walker.held = null;
    walker.hurry = this.pace;
    walker.squash.velocity -= 0.9;
  }
  // Put together again: whatever he was doing, he floats back to standing.
  #goHome(dt) {
    const {walker} = this.orange;
    walker.hurry = this.pace;
    if (!walker.held) return;
    walker.held.limp = false;
    walker.held.share *= exp(-dt * 9);
    if (walker.held.share < 0.01) walker.held = null;
  }

  // ---- The legs ----------------------------------------------------------------------
  // They stand there for a moment, stumble, and then run in circles around the rest of him.
  #stepLegs(dt) {
    const {orange, legs: l} = this,
      {walker: w} = l,
      {home, place, heading} = orange,
      loose = this.time - hold;
    l.age = max(0, loose);
    w.hurry = loose < 0.75 ? 0 : loose < 1.5 ? 0.5 : loose < 2.4 ? 3.0 : 2.1;
    if (loose > 0.75 && !this.panic) {
      this.panic = true;
      w.kick.velocity.add(V(0.3, 0.5, 0));
      w.stagger = 0.5;
    }
    const went = w.step(dt, {legs: l.limbs, arms: [0, 0]}),
      around = heading + max(0, l.age - 1) * 0.75 + 0.7,
      goal = V(place.x + sin(around) * 1.1, 0, place.z + cos(around) * 0.95),
      turn = atan2(goal.x - l.x, goal.z - l.z) - l.heading;
    if (loose > 0.9) l.heading += atan2(sin(turn), cos(turn)) * min(1, dt * 2.6);
    l.x += sin(l.heading) * went;
    l.z += cos(l.heading) * went;
    if (home) {
      const k = exp(-dt * 9),
        off = l.heading - heading;
      l.x = place.x + (l.x - place.x) * k;
      l.z = place.z + (l.z - place.z) * k;
      l.heading = heading + atan2(sin(off), cos(off)) * k;
    }
    l.place.makeRotationY(l.heading).setPosition(l.x, ground(l.x, l.z), l.z);
    l.back = l.place.clone().invert();
    l.rig.stand(l.place);
    const all = l.rig.matrices;
    if (home) {
      const k = ease(home.t / 0.8);
      all.forEach((m, i) => toward(m, orange.rig.matrices[i], k, orange.rig.bones[i].from));
    }
    writeBones(l.rig.picture, all);
    l.deep.visible = orange.peel.deep.visible;
    for (const e of l.ends) e.userData.put(all[e.userData.bone]);
  }

  // ---- Juice ---------------------------------------------------------------------------
  // It leaves where the blade is right now. Then it wells up all along the cut.
  #spill(dt) {
    const {orange, time, rim, way, a, o} = this,
      {mess, rig} = orange,
      M = rig.matrices[rig.id.top];
    if (this.stage === 'held') {
      const spots = rim.map(p => p.clone().applyMatrix4(M)),
        along = spots.map(p => p.dot(way)),
        first = min(...along),
        last = max(...along),
        blade = (time - dt) / sweep,
        next = time / sweep,
        center = o.clone().applyMatrix4(M),
        normal = a.clone().transformDirection(M);
      this.sheets ??= [];
      spots
        .map((p, i) => ({p, i, s: ((along[i] - first) / (last - first)) * 0.999}))
        .filter(({s}) => s >= blade && s < next)
        .sort((a, b) => a.s - b.s)
        .forEach(({p, i, s}) => {
          this.sheets[i] = mess.sweep(
            p,
            p.clone().sub(center).normalize(),
            way,
            normal,
            s,
            this.sheets[(i + 1) % rim.length] ?? this.sheets[(i + rim.length - 1) % rim.length],
          );
        });
    }
    if (this.time > 1.0 || !orange.on.splatter) return;
    this.wept += dt * 130 * exp(-time * 2.2);
    for (; this.wept > 1; this.wept--) {
      const p = rim[Math.floor(random() * rim.length)];
      mess.juice.splash(p.clone().applyMatrix4(M), p.clone().sub(o).transformDirection(M).multiplyScalar(0.22), {
        count: 1,
        spread: 0.1,
        size: 0.0075,
        around: 0.006,
      });
    }
  }
}
