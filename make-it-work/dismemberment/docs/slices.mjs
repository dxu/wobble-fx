import * as T from 'three';
import {floor, genChunk, genPartBox, round, spotsInside} from './chunk.mjs';
import {heart} from './cracks.mjs';
import {copyPiece, genPieceUniforms} from './piece.mjs';

// The last step of the breakdown. (A swipe of your own uses halves.mjs.)
// A knife goes through him several times, and for a moment nothing happens but thin lines of juice. Then he falls
// apart: whatever lies between the cuts is a slice of its own, with flat sides, and slides off the others.
//
// Every cut is a flat plane in the resting pose. A slice is everything on its own side of some of them.
const {min, max, sin, cos, sqrt} = Math,
  V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z),
  clamp = T.MathUtils.clamp;
const plane = (normal, through) => {
  const n = normal.normalize();
  return new T.Vector4(n.x, n.y, n.z, n.dot(through));
};
// Where the cuts are: under his mouth, between his mouth and his eyes, above his eyes, and down the middle.
export const cuts = {
  belly: plane(V(-0.06, 1, 0.13), V(0, 0.505, 0)),
  nose: plane(V(0.05, 1, 0.06), V(0, 0.656, 0.27)),
  brow: plane(V(-0.1, 1, -0.12), V(0, 0.826, 0.2)),
  middle: plane(V(1, 0.03, 0.04), V(-0.004, 0.73, 0.25)),
};
export const order = Object.keys(cuts); // as the shader counts them
// Which cuts each slice lies between: 1 above or to his left, -1 below or to his right
const slices = {
  bowl: {belly: -1},
  leftMouth: {belly: 1, nose: -1, middle: 1},
  rightMouth: {belly: 1, nose: -1, middle: -1},
  leftEye: {nose: 1, brow: -1, middle: 1},
  rightEye: {nose: 1, brow: -1, middle: -1},
  leftTop: {brow: 1, middle: 1},
  rightTop: {brow: 1, middle: -1},
};
// The flat sides of a slice, facing out
const sidesOf = name => Object.entries(slices[name]).map(([cut, side]) => cuts[cut].clone().multiplyScalar(-side));
export const outside = (sides, x) => max(-1, ...sides.map(s => s.x * x.x + s.y * x.y + s.z * x.z - s.w));

export class Slices {
  constructor(orange) {
    Object.assign(this, {orange, wept: 0});
    this.reset();
  }
  reset() {
    const {own, walker} = this.orange;
    if (this.pace !== undefined) {
      walker.hurry = this.pace;
      this.pace = undefined;
    }
    own.facets.value = 0;
    own.clean.value = false;
    own.seamOn.value.set(0, 0, 0, 0);
    this.apart = false;
    this.pieces = {};
    this.age = 0;
  }
  // Where a cut is right now, in the world
  place(name) {
    const M = this.orange.rig.matrices[this.orange.rig.id.top],
      {x, y, z, w} = cuts[name],
      n = V(x, y, z),
      at = name === 'middle' ? V(0, 0.68, 0) : heart.clone();
    return {at: at.addScaledVector(n, w - at.dot(n)).applyMatrix4(M), normal: n.transformDirection(M)};
  }
  // The knife went through. So far it only leaves a line. `way`: where the blade was going, in the world.
  cut(name, way) {
    const {orange} = this,
      {own, mess, rig, walker, face} = orange,
      i = order.indexOf(name),
      M = rig.matrices[rig.id.top],
      {normal} = this.place(name);
    own.seam.value.take(i, cuts[name]);
    own.seamOn.value.setComponent(i, 1);
    this.pace ??= walker.hurry ?? 1;
    Object.assign(walker, {stiff: true, hurry: 0}); // he doesn't dare to move
    face.clenched = true; // his slices are cut from his resting face, so his mouth has to be back in place by then
    const rim = this.#rim(name),
      middle = rim
        .reduce((sum, p) => sum.add(p), V())
        .divideScalar(rim.length)
        .applyMatrix4(M);
    let last = null;
    for (const p of rim) {
      const at = p.clone().applyMatrix4(M),
        out = at.clone().sub(middle).normalize(),
        share = clamp(0.5 + out.dot(way) * 0.5, 0, 1);
      last = share > 0.35 ? mess.sweep(at, out, way, normal, share * 0.7, last) : null;
    }
    if (face.mood.kind !== 'shock' || face.mood.since > 1.2) face.feel('shock', middle);
  }
  // Points on his skin all along a cut
  #rim(name, count = 40) {
    const {x, y, z, w} = cuts[name],
      n = V(x, y, z),
      o = heart.clone().addScaledVector(n, w - heart.dot(n)),
      e = V(0.31, 0.52, 0.79).cross(n).normalize(),
      g = n.clone().cross(e);
    return Array.from({length: count}, (_, i) => {
      const way = e
          .clone()
          .multiplyScalar(cos((i / count) * 6.2832))
          .addScaledVector(g, sin((i / count) * 6.2832)),
        p = o.clone().addScaledVector(way, 0.02);
      while (this.orange.depthAt(p) > 0 && p.distanceTo(heart) < 0.34) p.addScaledVector(way, 0.004);
      return p;
    }).filter(p => name !== 'middle' || outside(sidesOf('bowl'), p) > 0);
  }

  // ---- Everything lets go ----
  fallApart() {
    if (this.apart || this.orange.burst) return;
    const {orange} = this,
      {own, rig, eyes, lids, teeth, greens, stumps, mess} = orange;
    this.apart = true;
    const made = Object.keys(slices)
      .filter(name => name !== 'bowl')
      .map(name => this.#genSlice(name));
    orange.add(made);
    // What still stands on his legs is the lowest slice.
    this.#wear(own, 'bowl');
    for (const mesh of [...eyes.meshes, ...lids, teeth, greens]) mesh.visible = false;
    for (const k of [1, 2]) if (stumps[k]) stumps[k].userData.hidden = true;
    const box = genPartBox(
      spotsInside(orange, p => outside(sidesOf('bowl'), p) < 0),
      orange.shared,
      own,
      true,
    );
    box.userData.bone = rig.id.top;
    stumps.bowl = box;
    orange.scene.add(box);
    // Juice still holds on to both sides of every cut.
    const where = name => () =>
      name === 'bowl'
        ? (this.pieces.bowl?.lump.matrix ?? (orange.burst ? null : rig.matrices[rig.id.top]))
        : orange.home
          ? null
          : (this.pieces[name]?.lump.matrix ?? null);
    for (const [a, b, cut] of [
      ['bowl', 'leftMouth', 'belly'],
      ['bowl', 'rightMouth', 'belly'],
      ['leftMouth', 'leftEye', 'nose'],
      ['rightMouth', 'rightEye', 'nose'],
      ['leftEye', 'leftTop', 'brow'],
      ['rightEye', 'rightTop', 'brow'],
      ['leftMouth', 'rightMouth', 'middle'],
      ['leftEye', 'rightEye', 'middle'],
    ]) {
      const spots = this.#spotsOn(cut, 60).filter(p => outside(sidesOf(a), p) < 0.004 && outside(sidesOf(b), p) < 0.004);
      if (spots.length) mess.stick(spots, where(a), where(b), 15, 0.0105, 0.16, 0.46);
    }
  }
  // His legs give way. The lowest slice drops, too.
  dropBowl(way) {
    const {orange} = this,
      {own, rig, stumps} = orange;
    if (!this.apart || this.pieces.bowl) return;
    for (const k of [3, 4]) orange.sever(k, {limb: k, along: 0.3}, way.clone().multiplyScalar(0.5), 0);
    const bowl = this.#genSlice('bowl');
    orange.add([bowl]);
    bowl.lump.body.velocity.addScaledVector(way, 0.25);
    orange.scene.remove(stumps.bowl);
    delete stumps.bowl;
    for (const k of [3, 4]) if (stumps[k]) stumps[k].userData.hidden = true;
    orange.burst = true;
    orange.peel.mesh.visible = orange.peel.deep.visible = orange.peel.hollow.visible = false;
    own.facets.value = 0;
  }

  #wear(own, name) {
    const sides = sidesOf(name);
    sides.forEach((side, i) => own.facet.value.take(i, side));
    own.facets.value = sides.length;
    own.clean.value = true;
  }
  // Points spread over a cut
  #spotsOn(name, count) {
    const {x, y, z, w} = cuts[name],
      n = V(x, y, z),
      o = heart.clone().addScaledVector(n, w - heart.dot(n)),
      e = V(0.31, 0.52, 0.79).cross(n).normalize(),
      g = n.clone().cross(e),
      r = sqrt(max(0, round * round - o.distanceToSquared(heart))) * 0.92;
    return Array.from({length: count}, (_, i) => {
      const far = r * sqrt((i + 0.5) / count),
        t = i * 2.39996;
      return o
        .clone()
        .addScaledVector(e, far * cos(t))
        .addScaledVector(g, far * sin(t));
    });
  }
  #genSlice(name) {
    const {orange, pieces} = this,
      {rig, dice} = orange,
      own = copyPiece(orange.own, genPieceUniforms()),
      sides = sidesOf(name),
      top = rig.matrices[rig.id.top],
      holds = p => outside(sides, p) < 0,
      wild = () => dice() - 0.5;
    this.#wear(own, name);
    own.seam.value.set(orange.own.seam.value); // its edges stay wet
    own.seamOn.value.copy(orange.own.seamOn.value);
    const middle = spotsInside(orange, holds)
        .reduce((sum, p) => sum.add(p.sub(heart)), V())
        .setY(0),
      away = middle.lengthSq() > 1e-5 ? middle.normalize().transformDirection(top) : V();
    return (pieces[name] = genChunk(orange, {
      kind: 'slice',
      own,
      holds,
      stem: slices[name].brow === 1,
      limbs: (name === 'bowl' ? [3, 4] : [1, 2]).filter(k => orange.cuts[k] && outside(sides, orange.cuts[k].o) < 0.06),
      edge: Object.keys(slices[name])
        .flatMap(cut => [...this.#spotsOn(cut, 16), ...this.#rim(cut, 14)])
        .filter(p => outside(sides, p) < 0.004),
      velocity: away
        .multiplyScalar(name === 'bowl' ? 0 : (slices[name].nose === 1 ? 0.56 : 0.4) + 0.14 * dice())
        .add(V(wild() * 0.1, 0, wild() * 0.16)),
      whirl: V(wild() * 0.8, wild() * 1.2, wild() * 0.8),
      surfaces: () => this.#surfaces(name),
      viewer: () => this.viewer,
    }));
  }
  // What a slice can bump into: the ground, and every other slice. Each of those is a ball with flat sides cut off.
  #surfaces(name) {
    const {orange} = this,
      others = Object.keys(slices)
        .filter(other => other !== name && (this.pieces[other] || (other === 'bowl' && !orange.burst)))
        .map(other => {
          const M = other === 'bowl' && !this.pieces.bowl ? orange.rig.matrices[orange.rig.id.top] : this.pieces[other].lump.matrix;
          return {M, back: M.clone().invert(), sides: sidesOf(other)};
        });
    return [
      floor,
      ...others.map(({M, back, sides}) => p => {
        const x = p.clone().applyMatrix4(back),
          far = x.distanceTo(heart);
        let deep = round - far,
          out = null;
        if (deep <= 0) return null;
        for (const side of sides) {
          const d = side.w - (side.x * x.x + side.y * x.y + side.z * x.z);
          if (d <= 0) return null;
          if (d < deep) {
            deep = d;
            out = side;
          }
        }
        return {deep: min(deep, 0.03), out: (out ? V(out.x, out.y, out.z) : x.sub(heart)).transformDirection(M), grip: out ? 0.03 : 0.2}; // wet and slippery where it was cut
      }),
    ];
  }

  // Juice wells up along the cuts, until he falls apart.
  step(dt, viewer) {
    this.viewer = viewer;
    if (this.apart) this.orange.face.mood = {kind: 'shock', since: 0.9, at: null}; // he can't believe it
    const {orange} = this,
      {own, mess, rig} = orange,
      on = order.filter((_, i) => own.seamOn.value.getComponent(i) > 0);
    if (!on.length || this.apart || !orange.on.splatter) return;
    this.wept += dt * 34 * on.length;
    const M = rig.matrices[rig.id.top];
    for (; this.wept > 1; this.wept--) {
      const rim = this.#rim(on[Math.floor(Math.random() * on.length)], 26),
        p = rim[Math.floor(Math.random() * rim.length)];
      mess.juice.splash(p.clone().applyMatrix4(M), p.clone().sub(heart).transformDirection(M).multiplyScalar(0.12), {
        count: 1,
        spread: 0.04,
        size: 0.0062,
        around: 0.004,
      });
    }
  }
}
