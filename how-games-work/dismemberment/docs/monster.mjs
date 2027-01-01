// One orange and everything that can happen to him.
import * as T from 'three';
import {Rig, genBonePicture, writeBones} from './rig.mjs';
import {genGhost, genPeel, genInsideBox} from './body.mjs';
import {Eyeball} from './eyeball.mjs';
import {Face} from './face.mjs';
import {Halves} from './halves.mjs';
import {ground} from './forest.mjs';
import {genDice} from './dice.mjs';
import {Fours, genInside, genDamage, partOf, maxWounds} from './inside.mjs';
import {genPieceUniforms, copyPiece} from './piece.mjs';
import {eyes as eyeList, genEyes, genGreens, genLids, genTeeth} from './parts.mjs';
import {maxLumps} from './light.mjs';
import {Under} from './under.mjs';
import {Walker} from './walk.mjs';
import {Chain, Lump, toward} from './loose.mjs';
import {layers} from './layers.mjs';
import {Marks} from './marks.mjs';
import {Mess} from './mess.mjs';
import {Ribbon} from './ribbon.mjs';
import {Cracks, heart} from './cracks.mjs';
import {Apart} from './apart.mjs';
import {Shatter, wetGround} from './shatter.mjs';
import {Slices} from './slices.mjs';
import {Remains, defineWalk} from './solid.mjs';
import {Zones} from './zones.mjs';

const {min, max, sin, cos, PI, abs} = Math,
  V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z),
  clamp = (x, a = 0, b = 1) => max(a, min(b, x)),
  ease = t => t * t * (3 - 2 * t);
const sides = ['left', 'right'],
  arm = ['Upper', 'Fore', 'Hand'],
  leg = ['Thigh', 'Shin', 'Foot'],
  digits = ['Point', 'Middle', 'Small', 'Thumb'],
  toes = ['BigToe', 'LongToe', 'SmallToe'];
const limbBones = k => (k < 3 ? arm : leg).map(n => sides[(k - 1) % 2] + n); // limb 1 to 4: left arm, right arm, left leg, right leg

// Takes a mesh away for good. What it shares with all of him stays on the graphics chip.
function scrap(scene, mesh, whole) {
  const {geometry, material} = mesh;
  scene.remove(mesh);
  for (const one of [material].flat()) one.dispose();
  if (geometry === whole || geometry.userData.kept) return;
  for (const [name, corners] of Object.entries(whole.attributes)) if (geometry.attributes[name] === corners) geometry.deleteAttribute(name);
  geometry.dispose();
}
// The same corners with other triangles, without a second copy on the graphics chip
function share(from, index) {
  const g = new T.BufferGeometry();
  for (const [k, a] of Object.entries(from.attributes)) g.setAttribute(k, a);
  g.setIndex(index);
  return g;
}

export class Monster {
  // `kin`: another orange, to make one more of him for a horde. Both share everything that never changes, and one mess.
  // The first one draws the ground for all of them, and is the only one with a peel that comes off and marks to show.
  constructor({stage, bones, geometry, depth, depthInfo, sheets, actor, phone, start = {}, kin = null, cracks = kin?.shatter.cracks}) {
    const scene = new T.Group(),
      four = () => ({value: new Fours(maxLumps)}),
      shared = {...stage.shared, lumpFrom: four(), lumpTo: four()};
    this.group = scene;
    this.most = phone ? 9 : 15; // chips that fly or lie around at once
    this.flashes = new T.Group();
    this.blockers = Array.from({length: 8}, () => new T.Vector4(0, 9, 0, 0));
    this.start = {x: 0, z: 0, heading: 0, ...start};
    this.place = V();
    this.base = new T.Matrix4();
    this.center = V(0, 0.6, 0);
    this.on = Object.fromEntries(layers.map(({key}) => [key, true])); // which layers of the breakdown are on
    Object.assign(this, {shared, scene, sheets, geometry, actor, phone, corners: stage.level.corners, info: depthInfo, bytes: depth});
    const rig = (this.rig = new Rig(bones));
    this.dice = genDice(5);
    Object.assign(
      shared,
      kin
        ? Object.fromEntries(['depthMap', 'depthLow', 'depthSize', 'depthCount', 'cells', 'axisAt', 'axisWay'].map(name => [name, kin.shared[name]]))
        : genInside(rig, depth, depthInfo),
      genDamage(),
      {
        whole: kin?.shared.whole ?? {value: new T.Matrix4()},
        bones: {value: rig.picture},
        partIs: {value: partOf(rig)},
        turnTop: {value: new T.Matrix3()},
        teethGone: {value: 0},
        seedMap: {value: null},
        crackShow: {value: 0},
        layered: {value: 1},
        brisk: kin?.shared.brisk ?? {value: true},
        fine: kin?.shared.fine ?? {value: stage.level.fine},
        sunk: {value: 0},
        drips: {value: 1},
        upperLid0: {value: V()},
        upperLid1: {value: V()},
        lowerLid0: {value: V()},
        lowerLid1: {value: V()},
        topBone: {value: rig.id.top},
        hollow0: {value: 0},
        hollow1: {value: 0},
      },
    );
    this.partOf = partOf(rig);
    this.own = genPieceUniforms();
    // A picture that is drawn to can't be cloned with the others.
    const {solidMap, ...rest} = this.own,
      his = {...shared, ...rest};
    this.peel = genPeel(geometry, shared, sheets, this.own, true);
    this.eyes = genEyes(rig, his);
    this.lids = genLids(rig, his, sheets.wrap);
    this.teeth = genTeeth(rig, his);
    this.greens = genGreens(rig, his);
    scene.add(this.peel.mesh, this.peel.deep, this.peel.hollow, ...this.eyes.meshes, ...this.lids, this.teeth, this.greens);
    this.mess = kin?.mess ?? new Mess(this, phone, stage.level.corners);
    this.under = kin ? null : new Under(this.juice.area);
    this.kin = kin;
    this.crowd = [this]; // all who are on stage, if this is the first one
    this.eyeGone = [false, false];
    if (!kin) {
      this.ribbon = new Ribbon(this);
      scene.add(this.ribbon.mesh);
    }
    this.walker = new Walker(rig, actor);
    this.face = new Face(this);
    this.triangles = kin?.triangles ?? this.sortTriangles();
    this.zones = new Zones(this);
    if (!kin) {
      this.marks = new Marks(this);
      this.overlay = {group: new T.Group().add(this.zones.group, this.marks.group)};
    }
    this.breaks = true; // shots break pieces off him
    this.mortal = true; // and when little is left, that bursts
    this.shatter = new Shatter(this, cracks ?? new Cracks(this, phone ? {skin: 20, core: 3, grid: 40} : {skin: 42, core: 8}));
    this.solid = new Remains(this, phone ? 96 : 128);
    this.slices = new Slices(this);
    this.apart = new Apart(this);
    this.reset();
  }
  // Everything he drew, and everything his shaders need, for this picture.
  draw(renderer) {
    this.#drawSolids(renderer);
    this.mess.draw(renderer);
    this.#shadeGround(renderer);
    this.zones.draw();
    this.marks.draw();
  }
  // Rays into him and into loose pieces need a picture of what is solid there. A new piece gets it at once, and a change to all of
  // him can take a few frames. On a phone, a burst is spread over a few frames as well, and until then a piece only shows its peel: with forty
  // at once, an iPhone X never answered again.
  #drawSolids(renderer) {
    const {autoClear} = renderer;
    renderer.autoClear = false;
    for (const {peel, solid, loose, apart} of this.crowd) {
      const {phone} = this,
        brisk = this.shared.brisk.value;
      if (peel.deep.visible || apart.floats.length) solid.draw(renderer, brisk ? (phone ? 4e5 : 9e5) : Infinity);
      let left = phone && brisk ? 3e5 : Infinity;
      for (const {solid, box} of [...loose, ...apart.floats]) {
        if (!solid) continue;
        if (!solid.ready && left > 0) left = solid.draw(renderer, left);
        box.visible = solid.ready;
      }
    }
    renderer.autoClear = autoClear;
  }
  #shadeGround(renderer) {
    const {under} = this;
    under.start();
    for (const one of this.crowd) {
      if (one !== this && !one.burst) {
        under.add(one.center, 0.27);
        for (const [i, side] of sides.entries())
          if (!one.cuts[3 + i])
            under.add(
              one.rig
                .where(side + 'Foot')
                .add(one.rig.where(side + 'LongToe'))
                .multiplyScalar(0.5),
              0.1,
            );
      }
      for (const p of one.loose) {
        if (p.chain) for (const {p: at, r} of p.chain.nodes) under.add(at, r);
        else if (p.lump) under.add(p.lump.middle.clone().applyMatrix4(p.lump.matrix), p.size * 0.8);
        else if (!p.cord) under.add(p.middle, p.r);
      }
    }
    under.paint(renderer);
  }
  get liquid() {
    return this.mess.liquid;
  }
  get juice() {
    return this.mess.juice;
  }
  // Where to look for him: the spot he stands on, or where his top is falling.
  get spot() {
    const {place, halves} = this;
    return halves?.stage === 'falling' ? V(halves.fall.at.x, place.y, halves.fall.at.z) : place;
  }
  // Walk on from here. He wanders around the clearing.
  travel(dt, ahead) {
    const {place} = this,
      angle = Math.atan2(place.x, place.z) + 0.95,
      turn = Math.atan2(sin(angle) * 1.5 - place.x, cos(angle) * 1.5 - place.z) - this.heading;
    this.heading += clamp(Math.atan2(sin(turn), cos(turn)), -0.5, 0.5) * dt * 0.9 * min(1, (ahead / max(dt, 1e-5)) * 3);
    place.x += sin(this.heading) * ahead;
    place.z += cos(this.heading) * ahead;
    this.stand();
  }
  stand() {
    const {place} = this;
    place.y = ground(place.x, place.z);
    this.base.makeRotationY(this.heading).setPosition(place);
    this.back = this.base.clone().invert();
  }
  // Hits happen in the world, but he feels them where he stands.
  shove(at, push, limb, {walker, back} = this) {
    walker.push(at.clone().applyMatrix4(back), push.clone().applyMatrix3(new T.Matrix3().setFromMatrix4(back)), limb);
  }
  reset() {
    this.place.set(this.start.x, 0, this.start.z);
    this.heading = this.start.heading;
    this.restore();
  }
  // Everything that isn't a loose piece
  get whole() {
    return [this.peel.mesh, ...this.eyes.meshes, ...this.lids, this.teeth, this.greens];
  }
  // Whole again, right where he is
  restore() {
    this.stand();
    if (!this.kin) this.mess?.settle();
    for (const p of [...(this.loose ?? [])]) this.drop(p);
    if (this.legs) {
      const {meshes, rig, own} = this.legs;
      for (const m of meshes) scrap(this.scene, m, this.geometry);
      rig.picture.dispose();
      if (own.crumbled.value) own.goneMap.value.dispose();
    }
    for (const s of Object.values(this.stumps ?? {})) scrap(this.scene, s, this.geometry);
    if (this.walker) Object.assign(this.walker, {stiff: false, hurry: this.halves?.pace ?? this.walker.hurry}); // cut in half, he stood still
    this.loose = [];
    this.stumps = {};
    this.wounds = [];
    this.hits = {};
    this.cuts = {};
    this.belt = null;
    this.legs = null;
    this.halves = null;
    this.burst = false;
    for (const m of [...this.whole, this.peel.deep, this.peel.hollow]) m.visible = true;
    if (this.walker) this.walker.held = null;
    this.home = null;
    this.eyeGone = [false, false];
    this.eyes.meshes.forEach(m => {
      m.visible = true;
    });
    this.apart?.end();
    this.shatter?.reset();
    this.slices?.reset();
    this.shared.woundCount.value = 0;
    copyPiece(genPieceUniforms(), this.own);
    this.shared.lost.value = 0;
    this.shared.peeled.value = 0;
    this.shared.teethGone.value = 0;
    this.ribbon?.reset();
    this.face?.calm();
    this.zones?.heal();
    this.marks?.clear();
  }
  sortTriangles() {
    // each limb's own triangles, so a loose arm doesn't draw the rest of him
    const {index, attributes} = this.geometry,
      limb = attributes.limb,
      out = [[], [], [], [], []];
    for (let i = 0; i < index.count; i += 3) out[limb.getX(index.array[i + 2])].push(index.array[i], index.array[i + 1], index.array[i + 2]);
    return out.map(l => new T.BufferAttribute(new Uint16Array(l), 1));
  }

  // ---- Where a ray meets him ---------------------------------------------------------
  depthAt({x, y, z}) {
    // the same 3D picture the shaders read. Written out number by number, since a burst asks for a hundred thousand of them.
    const {size, low, step} = this.info,
      {bytes} = this,
      nx = size[0],
      ny = size[1],
      u = (x - low[0]) / step,
      v = (y - low[1]) / step,
      w = (z - low[2]) / step,
      i = Math.floor(u),
      j = Math.floor(v),
      k = Math.floor(w);
    if (i < 0 || j < 0 || k < 0 || i >= nx - 1 || j >= ny - 1 || k >= size[2] - 1) return -0.01;
    const a = u - i,
      b = v - j,
      c = w - k;
    let sum = 0;
    for (let d = 0; d < 2; d++)
      for (let e = 0; e < 2; e++) {
        const o = ((k + d) * ny + j + e) * nx + i,
          p = e ? b : 1 - b,
          q = d ? c : 1 - c;
        sum += (1 - a) * p * q * bytes[o];
        sum += a * p * q * bytes[o + 1];
      }
    return (sum / 255) * 0.064 - 0.01;
  }
  normalAt(x) {
    const e = 0.006,
      d = (a, b, c) => this.depthAt(V(x.x + a, x.y + b, x.z + c));
    return V(d(-e, 0, 0) - d(e, 0, 0), d(0, -e, 0) - d(0, e, 0), d(0, 0, -e) - d(0, 0, e)).normalize();
  }
  has(k, along, digit = 0) {
    const c = this.cuts[k];
    return !(c && along > c.along) && !(digit && this.cuts[4 + digit]);
  }
  strike(o, d) {
    let best = null;
    const keep = h => {
        if (h && (!best || h.t < best.t)) best = Object.assign(h, {who: this});
      },
      inv = new T.Matrix4();
    const probe = (name, M, r, more) => {
      // walk through the resting body along this bone's copy of the ray
      const b = this.rig.bones[this.rig.id[name]];
      inv.copy(M).invert();
      const a = o.clone().applyMatrix4(inv),
        u = d.clone().transformDirection(inv),
        axis = b.to.clone().sub(b.from),
        l2 = axis.lengthSq();
      const c = b.from.clone().add(b.to).multiplyScalar(0.5),
        far = Math.sqrt(l2) / 2 + r + 0.02,
        mid = c.sub(a).dot(u),
        miss = a.clone().addScaledVector(u, mid).distanceTo(b.from.clone().add(b.to).multiplyScalar(0.5));
      if (miss > far) return;
      for (let t = max(0, mid - far); t < mid + far; t += 0.003) {
        const x = a.clone().addScaledVector(u, t),
          k = clamp(x.clone().sub(b.from).dot(axis) / l2);
        if (x.distanceTo(b.from.clone().addScaledVector(axis, k)) > r || this.depthAt(x) < 0) continue;
        if (this.inHole(x)) continue;
        keep({t, name, bone: b.i, x, way: u.clone(), p: x.clone().applyMatrix4(M), ...more?.(x, k)});
        return;
      }
    };
    const M = this.rig.matrices,
      id = this.rig.id;
    if (!this.burst) {
      inv.copy(M[id.top]).invert();
      const a = o.clone().applyMatrix4(inv),
        u = d.clone().transformDirection(inv),
        mid = V(0, 0.6, 0).sub(a).dot(u),
        miss = a
          .clone()
          .addScaledVector(u, mid)
          .distanceTo(V(0, 0.6, 0));
      if (miss < 0.36)
        for (let t = max(0, mid - 0.36); t < mid + 0.36; t += 0.003) {
          const x = a.clone().addScaledVector(u, t);
          if (x.distanceTo(V(0, 0.6, 0)) > 0.335) continue;
          const e = eyeList.findIndex((e, i) => !this.eyeGone[i] && x.distanceTo(e.at) < e.r);
          if (e >= 0) {
            keep({t, name: 'eye', eye: e, bone: id.top, x, way: u.clone(), p: x.clone().applyMatrix4(M[id.top])});
            break;
          }
          if (this.depthAt(x) < 0 || this.inHole(x) || this.inMouth(x)) continue;
          if (this.belt && x.clone().sub(this.belt.o).dot(this.belt.a) < 0) continue;
          const under = x.y < 0.5 ? 'hips' : 'top';
          keep({t, name: 'ball', bone: id[under], x, way: u.clone(), p: x.clone().applyMatrix4(M[id.top])});
          break;
        }
    }
    for (let k = 1; k < 5; k++) {
      if (this.burst || (this.belt && k > 2)) continue;
      limbBones(k).forEach((n, i) => {
        const b = this.rig.bones[id[n]];
        if (this.cuts[k] && this.cuts[k].along < i + 0.05) return;
        probe(n, M[id[n]], max(...b.r) + (i === 2 ? 0.03 : 0.016), (x, t) =>
          this.cuts[k] && i + t > this.cuts[k].along ? {t: 1e9} : {limb: k, along: i + t},
        );
      });
      if (k < 3 && !this.cuts[k])
        digits.forEach((f, j) => {
          const digit = (k - 1) * 4 + j + 1;
          if (this.cuts[4 + digit]) return;
          for (let i = 1; i < 4; i++) probe(sides[k - 1] + f + i, M[id[sides[k - 1] + f + i]], 0.026, (x, t) => ({limb: k, digit, along: 2 + i + t}));
        });
    }
    for (const l of this.loose) {
      if (l.chain)
        for (const q of l.chain.links) {
          const a = q.a.p,
            u = q.b.p.clone().sub(a),
            n = u.length() || 1e-6,
            r = max(q.a.r, q.b.r) + 0.02;
          u.divideScalar(n);
          const w = o.clone().sub(a),
            dd = d.clone().addScaledVector(u, -d.dot(u)),
            ww = w.addScaledVector(u, -w.dot(u)),
            A0 = dd.lengthSq(),
            B0 = dd.dot(ww),
            D = B0 * B0 - A0 * (ww.lengthSq() - r * r);
          if (D < 0) continue;
          const t = (-B0 - Math.sqrt(D)) / A0,
            s = o.clone().addScaledVector(d, t).sub(a).dot(u);
          if (t > 0 && s > -r && s < n + r) keep({t, name: 'loose', piece: l, bone: -1, p: o.clone().addScaledVector(d, t), way: d.clone()});
        }
      else if (l instanceof Eyeball) {
        const t = l.middle.clone().sub(o).dot(d);
        if (t > 0 && o.clone().addScaledVector(d, t).distanceTo(l.middle) < l.r)
          keep({t: t - l.r * 0.9, name: 'eyeball', piece: l, bone: -1, p: o.clone().addScaledVector(d, t - l.r * 0.9), way: d.clone()});
      } else if (l.lump && !best && l.age > 0.4) {
        const c = l.lump.middle.clone().applyMatrix4(l.lump.matrix),
          t = c.clone().sub(o).dot(d);
        if (t > 0 && o.clone().addScaledVector(d, t).distanceTo(c) < l.size) keep({t, name: 'loose', piece: l, bone: -1, p: c, way: d.clone()});
      }
    }
    if (this.legs) {
      const l = this.legs,
        m = l.rig.where('hips').add(V(0, -0.05, 0)),
        t = m.clone().sub(o).dot(d);
      if (t > 0 && o.clone().addScaledVector(d, t).distanceTo(m) < 0.3)
        keep({t: t - 0.25, name: 'legs', bone: -1, p: o.clone().addScaledVector(d, t - 0.25), way: d.clone()});
    }
    return best;
  }
  inHole(x) {
    return (
      this.shatter.isGone(x) || this.wounds.some(w => w.r > 0.012 && x.distanceTo(w.x) < w.r * 0.85 && x.clone().sub(w.x).dot(w.way) < w.r * 0.8)
    );
  }
  inMouth(x) {
    const line = 0.566 - 1.75 * x.x * x.x + 0.1 * x.x;
    return x.z > 0.1 && Math.hypot(x.x / 0.145, (x.y - line) / 0.04) < 0.92;
  }

  // What everyone sees and feels when something breaks
  react(kind, h, way, w) {
    const {mess, face, rig} = this,
      M = b => rig.matrices[b],
      out = h.x && h.bone >= 0 ? this.normalAt(h.x).transformDirection(M(h.bone)) : way.clone().negate();
    if (kind === 'peel' || kind === 'pulp') {
      mess.hit(h.p, out, way, kind === 'pulp', h.limb ? 0.6 : 1);
      face.feel('hurt', h.p);
    }
    if (kind === 'loose' || kind === 'juice' || kind === 'cord') mess.hit(h.p, V(0, 1, 0), way, true, 0.5);
    if (kind === 'teeth') for (const p of h.teeth) mess.bits.throwPip(p, V(sin(this.heading), 0.4, cos(this.heading)), 0.0125);
    if (kind === 'slash') {
      for (let i = 0; i < 6; i++) mess.hit(h.a.clone().lerp(h.b, i / 5), out, way, true, 0.35);
      face.feel('hurt', h.p);
    }
    if (kind === 'eye') {
      const forward = V(0, 0.1, 1).transformDirection(M(rig.id.top)),
        {ball, socket} = h;
      mess.hit(h.p, forward, way, true, 0.9);
      mess.stick(
        [V(0, 0, 0)],
        () =>
          new T.Matrix4().multiplyMatrices(
            M(rig.id.top),
            new T.Matrix4().makeTranslation(...socket.clone().add(V((this.dice() - 0.5) * 0.05, (this.dice() - 0.5) * 0.05, -0.02))),
          ),
        () => new T.Matrix4().makeTranslation(...ball.at[8]),
        5,
        0.0055,
        0.12,
        0.26,
      );
      mess.pours.push({
        at: socket.clone().add(V(0, -eyeList[h.eye].r * 0.6, 0)),
        out: V(0, -0.3, 1),
        where: () => (this.eyeGone[h.eye] && !this.home ? M(rig.id.top) : null),
        side: 1,
        size: 0.5,
        age: 0.4,
        wide: 0.02,
      });
      face.feel('shock', ball.middle, () => ball.middle);
    }
    if (kind === 'limb') {
      const {site, piece} = h,
        ring = this.across(site, site.r * 0.55),
        at = s => () => (this.home ? null : s);
      mess.sever({
        at: h.p,
        out: h.out,
        way,
        radius: site.digit ? 0.022 : 0.05,
        ends: ring,
        both: site.a,
        near: () => (this.home ? null : this.near(site.bone)),
        far: () => (this.loose.includes(piece) && !this.home ? piece.chain.matrices[site.bone] : null),
      });
      if (!site.digit) face.feel('shock', h.p, () => this.loose.includes(piece) && piece.chain.nodes[1].p);
      else face.feel('hurt', h.p);
    }
    if (kind === 'half') face.feel('shock', h.p, () => this.legs && this.legs.rig.where('hips'));
  }
  // Where a bone's stump is, also after the legs ran off
  near(bone) {
    return this.legs && this.rig.bones[bone].name.match(/Thigh|Shin|Foot|Toe/) ? this.legs.rig.matrices[bone] : this.rig.matrices[bone];
  }
  // Points spread evenly over a cut
  across({o, a}, r, count = 16) {
    const e = V(0.31, 0.52, 0.79).cross(a).normalize(),
      g = a.clone().cross(e);
    return Array.from({length: count}, (_, i) => {
      const q = r * Math.sqrt((i + 0.5) / count),
        t = i * 2.39996;
      return o
        .clone()
        .addScaledVector(e, q * cos(t))
        .addScaledVector(g, q * sin(t));
    });
  }

  // ---- A shot ------------------------------------------------------------------------------
  // `way`: where the ball was going, in the world. While he is being put back together, nothing can break off him.
  hit(h, way) {
    if (this.home) return;
    const {on} = this,
      push = way.clone().multiplyScalar(1.5 * (h.power ?? 1));
    if (h.name === 'loose') {
      h.piece.chain?.push(
        way
          .clone()
          .multiplyScalar(2.6)
          .add(V(0, 2.2, 0))
          .multiplyScalar(h.power ?? 1),
        h.p,
      );
      h.piece.lump?.push(
        way
          .clone()
          .multiplyScalar(1.6)
          .add(V(0, 1.6, 0)),
      );
      this.react('loose', h, way);
      return;
    }
    if (h.name === 'eyeball') {
      if (h.piece.cord) {
        h.piece.snap(way);
        this.react('cord', h, way);
      } else {
        h.piece.push(way);
        this.react('loose', h, way);
      }
      return;
    }
    if (h.name === 'legs') {
      this.shove(h.p, push.clone().multiplyScalar(1.4), null, this.legs);
      this.react('juice', h, way);
      return;
    }
    this.zones.hit(h, h.power);
    const breaks = this.breaks && on.cracks && on.wounds;
    if (this.mortal && breaks && (this.zones.total <= 0 || this.shatter.left < 0.38)) {
      this.explode(way, h.x);
      return;
    }
    if (on.reaction) this.shove(h.p, push.clone().multiplyScalar(h.limb ? 0.55 : 1), h.limb ? sides[(h.limb - 1) % 2] : null);
    if (!on.wounds) {
      this.face.feel('hurt', h.p);
      return;
    }
    if (h.name === 'eye') {
      this.popEye(h.eye, way);
      return;
    }
    const into = h.way.clone().multiplyScalar(0.55).addScaledVector(this.normalAt(h.x), -0.6).normalize(),
      key = h.digit ? 'd' + h.digit : h.limb ? h.name : 'ball';
    this.hits[key] = (this.hits[key] ?? 0) + 1;
    if (h.digit) {
      if (on.split) this.sever(4 + h.digit, {limb: h.limb, digit: h.digit, along: h.along}, way);
      return;
    }
    if (h.limb) {
      const i = min(2, Math.floor(h.along)),
        size = [0.05, 0.046, 0.04][i] * (h.limb > 2 ? 1.12 : 1),
        g = this.wound(h, into, size * 0.62, 0.0, size);
      if (g.hits > 1) {
        g.R = size * 1.15;
        g.R2 = size * 1.0;
      }
      this.chips(g, h, way, g.hits === 1 ? 2 : 1, g.hits > 1 ? 2 : 0);
      if (on.split && (g.hits > 2 || this.hits[key] > 3 || h.power > 2)) this.sever(h.limb, {limb: h.limb, along: h.along}, way);
      else this.react(g.hits > 1 ? 'pulp' : 'peel', h, way, g);
      return;
    }
    // The first shot in a spot tears a hole. The next ones break him down.
    const hurt =
      this.wounds.some(w => !w.to && !w.socket && !w.limb && w.x.distanceTo(h.x) < w.R * 1.5 + 0.02) ||
      this.shatter.bare[this.shatter.cracks.cellAt(h.x).i];
    if (breaks && (hurt || h.how)) {
      const broke = this.crumble(h.x, way, h.how ?? {deep: this.dice() < 0.6 ? 2 : 0, reach: 0.115, most: this.phone ? 3 : 5});
      if (broke.length) {
        this.react(broke.some(p => p.deep) ? 'pulp' : 'peel', h, way);
        this.knockTeeth(h, way);
        return;
      }
    }
    const g = this.wound(h, into, 0.05, 0, 0.125);
    this.chips(g, h, way, g.hits === 1 ? 4 : 2, g.hits > 1 ? 4 : 0);
    this.react(g.hits > 1 ? 'pulp' : 'peel', h, way, g);
    this.knockTeeth(h, way);
  }
  // A hit opens a wound in the resting body. More hits nearby dig it wider and deeper.
  wound(h, into, r1, r2, most) {
    const same = q => (q.limb ?? 0) === (h.limb ?? 0) && !q.to;
    let w = this.wounds.filter(q => same(q) && q.x.distanceTo(h.x) < q.R * 1.35 + 0.012).sort((a, b) => a.x.distanceTo(h.x) - b.x.distanceTo(h.x))[0];
    if (!w) w = this.open({x: h.x.clone(), way: into, R: 0, R2: 0, r: 0, r2: 0, hits: 0, limb: h.limb, bone: h.name === 'ball' ? null : h.bone});
    w.was = {x: w.x.clone(), R: w.R, R2: w.R2};
    w.hits++;
    if (w.hits === 1) {
      w.R = r1;
      w.R2 = r2;
    } else {
      w.x.lerp(h.x, 0.25);
      w.R = min(most, w.R * 1.22 + 0.007);
      w.R2 = min(most * 0.92, w.R2 ? w.R2 * 1.26 + 0.006 : w.R * 0.74);
    }
    return w;
  }
  open(w) {
    if (this.wounds.length < maxWounds) {
      w.i = this.wounds.length;
      this.wounds.push(w);
    } else {
      const old = this.wounds.reduce((a, b) => (b.R < a.R ? b : a));
      w.i = old.i;
      this.wounds[w.i] = w;
    }
    return w;
  }

  // What flies off is what the wound just lost: slices of the peel, then clumps of juice sacs.
  chips(w, h, way, peels, pulps) {
    if (!this.on.cracks) return [];
    if (this.phone) {
      peels = min(peels, 2);
      pulps = min(pulps, 2);
    }
    const M = this.rig.matrices[h.name === 'ball' ? this.rig.id.top : h.bone],
      start = this.dice() * 6.28,
      made = [];
    const add = (kind, i, n) => {
      const wide = (PI / n) * (0.72 + 0.2 * this.dice()),
        turn = start + ((i + 0.5) / n) * 2 * PI,
        own = genPieceUniforms(),
        R = w.R,
        R2 = max(w.R2, 0.02),
        before = genDamage(),
        list = this.wounds.filter(q => q !== w && q.x.distanceTo(w.x) < q.R + R);
      if (w.was.R > 0) list.push({x: w.was.x, way: w.way, R: w.was.R, R2: w.was.R2, r: w.was.R, r2: w.was.R2});
      list.slice(0, 6).forEach((q, k) => {
        before.wounds.value.put(k, q.x.x, q.x.y, q.x.z, q.R);
        before.woundWay.value.put(k, q.way.x, q.way.y, q.way.z, q.R2);
      });
      before.woundCount.value = min(6, list.length);
      own.shardAt.value.set(w.x.x, w.x.y, w.x.z, R);
      own.shardWay.value.set(w.way.x, w.way.y, w.way.z, R2);
      own.shardCut.value.set(turn, wide, kind, w.i);
      const u = w.way,
        e = u
          .clone()
          .cross(V(0.31, 0.82, 0.47))
          .normalize(),
        g = u.clone().cross(e),
        out = e.clone().multiplyScalar(cos(turn)).addScaledVector(g, sin(turn)),
        side = u.clone().cross(out),
        reach = kind === 1 ? R * 1.05 : R2 * 1.05,
        deep = kind === 1 ? 0.013 : R2 * 0.5,
        mid = w.x
          .clone()
          .addScaledVector(out, reach * 0.5)
          .addScaledVector(u, deep),
        high = kind === 1 ? 0.034 : R2 * 0.85;
      const rest = [
          [-0.45, 0, 0],
          [0.5, 0, 0],
          [0, 0.5, 0],
          [0, -0.5, 0],
          [0, 0, 0.28],
          [0, 0, -0.28],
        ].map(([a, b, c]) =>
          mid
            .clone()
            .addScaledVector(out, a * reach)
            .addScaledVector(side, b * reach * min(1.2, wide * 1.3))
            .addScaledVector(u, c * high),
        ),
        away = u.clone().negate().transformDirection(M),
        v = away
          .multiplyScalar(kind === 1 ? 1.5 : 1.1)
          .addScaledVector(out.clone().transformDirection(M), 0.55 + 0.9 * this.dice())
          .add(V((this.dice() - 0.5) * 0.7, 0.9 + 1.1 * this.dice(), 0.2 * this.dice())),
        lump = new Lump(rest, M, v, V(this.dice() - 0.5, this.dice() - 0.5, this.dice() - 0.5).multiplyScalar(22), 0.005);
      const limb = h.limb ?? 0,
        frame = new T.Matrix4().makeBasis(out, side, u).setPosition(mid),
        box = genInsideBox(frame, V(reach * 0.75, reach * 0.8, high), {...this.shared, ...before}, own, {
          part: h.name === 'ball' ? 0 : this.partOf[h.bone],
          limb,
          digit: h.digit ?? 0,
          shard: true,
        }),
        meshes = [box];
      box.renderOrder = 1;
      let picture = null;
      if (kind === 1) {
        const near = this.trianglesNear(w.x, R * 1.6, limb);
        if (near) {
          const geometry = share(this.geometry, near);
          const p = genPeel(geometry, {...this.shared, ...before}, this.sheets, own);
          const all = this.rig.matrices;
          picture = genBonePicture(all.length);
          p.mesh.material.uniforms.bones = {value: picture};
          p.mesh.customDepthMaterial.uniforms = p.mesh.material.uniforms;
          meshes.push(p.mesh);
          lump.pose = m =>
            writeBones(
              picture,
              all.map(() => m),
            );
        }
      }
      const piece = {kind: 'chip', lump, meshes, box, picture, size: reach * 0.8, bone: h.name === 'ball' ? 'top' : h.bone, wound: w, age: 0};
      this.#carryPiece(piece);
      this.scene.add(...meshes);
      this.loose.push(piece);
      made.push(piece);
    };
    for (let i = 0; i < peels; i++) add(1, i, peels);
    for (let i = 0; i < pulps; i++) add(2, i, pulps);
    const chips = this.loose.filter(l => l.kind === 'chip'),
      {most} = this;
    for (const c of chips.slice(0, max(0, chips.length - most))) this.drop(c);
    return made;
  }
  // How many exact steps a ray takes after the picture, see solid.mjs
  refine(steps) {
    this.shared.fine.value = steps;
    this.group.traverse(({material}) => {
      for (const m of [material ?? []].flat())
        if (m.uniforms?.mapped) {
          const defines = defineWalk(m.uniforms.mapped.value, steps);
          if (defines.FINE === m.defines.FINE) continue;
          m.defines = defines;
          m.needsUpdate = true;
        }
    });
  }
  // Rays into him only start where there is a hole, so only those triangles are drawn a second time.
  // Only the triangles close to a hole need rays: first those of the ball, then those of his limbs.
  aimDeep() {
    const key =
      this.shared.peeled.value > 0
        ? 'all'
        : this.shatter.version + this.wounds.map(w => [w.i, w.R.toFixed(3), w.x.x.toFixed(3), w.x.y.toFixed(3)].join()).join(';');
    if (key === this.deepKey) return;
    this.deepKey = key;
    const {deep} = this.peel;
    const {position} = this.geometry.attributes,
      {limb, bone} = this.geometry.attributes,
      {array} = this.geometry.index,
      on = new Uint8Array(position.count),
      ball = [],
      limbs = [],
      q = V(),
      ab = V();
    for (let i = 0; i < position.count; i++) {
      if (key === 'all') {
        on[i] = 1;
        continue;
      }
      q.fromBufferAttribute(position, i);
      const k = limb.getX(i);
      // An arm that is still on is whole, even if it hangs from nothing.
      if (this.own.crumbled.value && (!k || (this.cuts[k] && q.distanceTo(heart) < 0.34)) && this.shatter.isOpen(q)) {
        on[i] = 1;
        continue;
      }
      for (const w of this.wounds) {
        let d = q.distanceTo(w.x);
        if (w.to) {
          ab.copy(w.to).sub(w.x);
          const t = clamp(q.clone().sub(w.x).dot(ab) / ab.lengthSq());
          d = q.distanceTo(ab.multiplyScalar(t).add(w.x));
        }
        if (d < w.R * 1.5 + 0.03) {
          on[i] = 1;
          break;
        }
      }
    }
    for (let i = 0; i < array.length; i += 3)
      if (on[array[i]] || on[array[i + 1]] || on[array[i + 2]])
        (limb.getX(array[i + 2]) < 0.5 && this.partOf[bone.getX(array[i + 2])] === 0 ? ball : limbs).push(array[i], array[i + 1], array[i + 2]);
    const old = deep.geometry;
    deep.geometry = share(this.geometry, new T.BufferAttribute(new Uint16Array([...ball, ...limbs]), 1));
    deep.geometry.addGroup(0, ball.length, 0);
    deep.geometry.addGroup(ball.length, limbs.length, 1);
    if (old !== this.geometry) {
      for (const name in old.attributes) old.deleteAttribute(name);
      old.dispose();
    }
  }
  trianglesNear(x, r, limb) {
    const {position, limb: own} = this.geometry.attributes,
      {array} = this.geometry.index,
      out = [],
      r2 = r * r,
      near = i => (position.getX(i) - x.x) ** 2 + (position.getY(i) - x.y) ** 2 + (position.getZ(i) - x.z) ** 2 < r2;
    for (let i = 0; i < array.length; i += 3)
      if (near(array[i]) || near(array[i + 1]) || near(array[i + 2]))
        if (own.getX(array[i + 2]) === limb || !limb) out.push(array[i], array[i + 1], array[i + 2]);
    return out.length ? new T.BufferAttribute(new Uint16Array(out), 1) : null;
  }
  // Everything that needs a shader, for buildShaders: he himself, one of each thing that isn't there before he is hit, and what paints
  // his pictures. Three.js throws a shader away with the last thing that uses it, so these also keep them for the next time.
  shaders(stage) {
    const box = mapped => genInsideBox(new T.Matrix4(), V(0.01, 0.01, 0.01), this.shared, this.own, {part: 0, mapped}),
      {scene, overlay} = stage,
      {liquid, juice} = this;
    this.spares = new T.Group().add(
      box(false),
      box(true),
      ...this.peel.deep.material.map(material => Object.assign(new T.Mesh(this.geometry, material), {frustumCulled: false})),
      ...new Eyeball(this, 0, V()).meshes,
    );
    this.ghosts = new T.Group().add(...genGhost(this.geometry, this.shared, this.own, {value: 0}));
    return [
      {what: this.group, scene},
      {what: this.spares, scene},
      {what: this.flashes, into: stage.wet, scene: stage.liquids},
      {what: this.overlay.group, into: null, scene: overlay},
      {what: this.ghosts, into: null, scene: overlay},
      {what: this.solid.quads, into: this.solid.target},
      {what: liquid.balls, into: liquid.sum},
      {what: liquid.blur, into: liquid.half},
      {what: juice.stamper, into: juice.map},
      {what: juice.drier, into: juice.map},
      {what: this.under.spots, into: this.under.map},
    ];
  }
  drop(p) {
    for (const m of p.meshes) scrap(this.scene, m, this.geometry);
    p.picture?.dispose();
    p.chain?.picture.dispose();
    p.map?.dispose();
    if (!p.solid?.kept) p.solid?.dispose();
    const i = this.loose.indexOf(p);
    if (i >= 0) this.loose.splice(i, 1);
  }

  // The eye leaves its socket and hangs on a cord. Behind it, the hole goes down to the pulp.
  popEye(i, way) {
    const e = eyeList[i],
      M = this.rig.matrices[this.rig.id.top],
      ball = new Eyeball(this, i, way),
      into = V(-e.at.x * 0.3, (0.6 - e.at.y) * 0.3, -1).normalize();
    this.eyeGone[i] = true;
    this.eyes.meshes[i].visible = false;
    this.scene.add(...ball.meshes);
    this.loose.push(ball);
    const w = this.open({x: e.at.clone(), way: into, R: e.r * 0.9, R2: e.r * 0.98, r: 0, r2: 0, hits: 2, socket: true});
    this.react('eye', {p: e.at.clone().applyMatrix4(M), ball, socket: e.at, eye: i}, way, w);
    if (!this.on.rope) ball.snap(way);
    return ball;
  }
  knockTeeth(h) {
    const M = this.rig.matrices,
      id = this.rig.id,
      out = [];
    for (const t of this.teeth.userData.teeth)
      if (!((this.shared.teethGone.value >> t.id) & 1) && t.at.distanceTo(h.x) < 0.062) {
        this.shared.teethGone.value |= 1 << t.id;
        out.push(t.at.clone().applyMatrix4(M[id[t.upper ? 'top' : 'jaw']]));
      }
    if (out.length) this.react('teeth', {p: h.p, teeth: out}, V(0, 0, -1));
  }

  // ---- Cutting off a limb or a finger -------------------------------------------------------------
  // `limb`: 1 left arm, 2 right arm, 3 left leg, 4 right leg. `along`: how far down it, from 0 at the shoulder or hip, over 1 at the
  // elbow or knee and 2 at the wrist or ankle, to about 3 at the tip. `id`: 1 to 4 for limbs, 5 to 12 for fingers.
  // `rag`: 1 for a break, 0 for a blade. `tilt` leans the blade.
  site(at) {
    const {rig} = this,
      k = at.limb;
    let names, i, f;
    if (at.digit) {
      const n = sides[k - 1] + digits[(at.digit - 1) % 4];
      names = [1, 2, 3].map(j => n + j);
      i = clamp(Math.floor(at.along - 3), 0, 2);
      f = at.along - 3 - i;
    } else {
      names = limbBones(k);
      i = clamp(Math.floor(at.along), 0, 2);
      f = at.along - i;
    }
    const b = rig.bones[rig.id[names[i]]],
      way = b.to.clone().sub(b.from).normalize(),
      o = b.from.clone().lerp(b.to, f);
    if (at.tilt) way.addScaledVector(at.tilt, 1).normalize();
    return {...at, o, a: way, bone: b.i, name: b.name, r: at.digit ? 0.026 : max(...b.r) * (i === 2 ? 1.75 : 1.28)};
  }
  frame(s) {
    const e = V(0, 0, 1).addScaledVector(s.a, -s.a.z).normalize();
    return new T.Matrix4().makeBasis(e.clone().cross(s.a), e, s.a).setPosition(s.o);
  }
  mark(own, id, s, rag) {
    own.cutAt.value.put(id, s.o.x, s.o.y, s.o.z, s.along);
    own.cutWay.value.put(id, s.a.x, s.a.y, s.a.z, 1);
    own.cutRag.value[id] = rag;
  }
  // `calm` leaves out the splash.
  sever(id, at, way, rag = 1, calm = false) {
    at.along = at.digit ? clamp(at.along, 3.15, 5.6) : clamp(at.along, 0.24, at.limb < 3 ? 2.6 : 2.05); // only where there is a joint to hold on to
    if (this.cuts[id] && this.cuts[id].along <= at.along + 0.03) return null;
    if (this.belt && at.limb > 2) return null;
    const {rig} = this,
      s = this.site(at),
      upper = this.cuts[id];
    const fingersGone = Object.keys(this.cuts)
        .map(Number)
        .filter(c => c > 4),
      own = copyPiece(this.own, genPieceUniforms());
    own.kept.value = 0;
    own.root.value = id;
    own.rootAt.value.set(s.o.x, s.o.y, s.o.z, s.along);
    own.rootWay.value.set(s.a.x, s.a.y, s.a.z, 1);
    own.rootRag.value = rag;
    this.mark(this.own, id, s, rag);
    this.cuts[id] = s;
    const M = rig.matrices,
      out = s.a.clone().transformDirection(M[s.bone]),
      k = at.limb;
    // The loose piece as a chain of joints, from how he stands right now
    const link = (velocity, spin, off = V()) =>
      new Chain(
        this.joints(s, upper).map(j => ({...j, at: j.at.add(off)})),
        M.map(m => m.clone().premultiply(new T.Matrix4().makeTranslation(...off))),
        velocity,
        spin,
      );
    const chain = link(
        way
          .clone()
          .multiplyScalar(rag ? 1.2 : 0.5)
          .addScaledVector(out, 0.8)
          .add(V(0, k < 3 ? 1.5 : 0.6, 0.2)),
        V((this.dice() - 0.5) * 8, (this.dice() - 0.5) * 7, (this.dice() - 0.5) * 8),
      ),
      geometry = share(this.geometry, this.triangles[k]);
    const shared = {...this.shared, bones: {value: chain.picture}},
      p = genPeel(geometry, shared, this.sheets, own);
    const size = V(s.r, s.r, at.digit ? 0.03 : 0.052),
      part = this.partOf[s.bone],
      end = genInsideBox(this.frame(s), size, this.shared, own, {part, limb: k, digit: at.digit ?? 0}),
      stump = genInsideBox(this.frame(s), size, this.shared, this.own, {part, limb: k, digit: at.digit ?? 0});
    if (this.stumps[id]) this.scene.remove(this.stumps[id]);
    stump.userData.bone = s.bone;
    this.stumps[id] = stump;
    end.userData.bone = s.bone;
    const ends = [end];
    if (upper) {
      const e = genInsideBox(this.frame(upper), size, this.shared, own, {part: this.partOf[upper.bone], limb: k});
      e.userData.bone = upper.bone;
      ends.push(e);
    }
    if (!at.digit && k < 3)
      for (const c of fingersGone.filter(c => (c - 5) >> 2 === k - 1)) {
        const e = genInsideBox(this.frame(this.cuts[c]), V(0.026, 0.026, 0.03), this.shared, own, {
          part: this.partOf[this.cuts[c].bone],
          limb: k,
          digit: c - 4,
        });
        e.userData.bone = this.cuts[c].bone;
        ends.push(e);
        if (this.stumps[c]) {
          this.scene.remove(this.stumps[c]);
          delete this.stumps[c];
        }
      }
    const piece = {
      kind: 'limb',
      id,
      limb: k,
      chain,
      link,
      joints: () => this.joints(s, upper),
      hanging: !this.on.ragdoll,
      meshes: [p.mesh, p.deep, p.hollow, ...ends],
      deep: p.deep,
      hollow: p.hollow,
      ends,
      age: 0,
      site: s,
      own,
    };
    chain.upload();
    for (const e of ends) e.userData.put(chain.matrices[e.userData.bone]);
    stump.userData.put(M[s.bone]);
    this.scene.add(...piece.meshes, stump);
    this.loose.push(piece);
    if (!calm) this.react('limb', {p: s.o.clone().applyMatrix4(M[s.bone]), out, bone: s.bone, x: s.o, piece, site: s}, way);
    return piece;
  }

  // The joints of what lies past a cut, and which bones each one carries
  joints(s, upper) {
    const {rig} = this,
      M = rig.matrices,
      k = s.limb,
      side = sides[(k - 1) % 2],
      joints = [{at: s.o.clone().applyMatrix4(M[s.bone]), r: s.digit ? 0.014 : 0.036, bones: []}],
      i = Math.floor(s.along);
    const add = (name, r, end) => {
        const at = rig.where(name, end ? 'to' : 'from');
        if (joints.at(-1).at.distanceTo(at) > 0.012 || (end && joints.length === 1)) joints.push({at, r, bones: []});
      },
      give = names => joints.at(-1).bones.push(...names.map(n => rig.id[n]));
    if (s.digit) {
      const n = side + digits[(s.digit - 1) % 4];
      give([n + (i - 2)]);
      for (let j = i - 1; j < 4; j++) {
        add(n + j, 0.013);
        give([n + j]);
      }
      add(n + 3, 0.012, true);
    } else {
      const list = limbBones(k),
        fingers = digits.flatMap(f => [1, 2, 3].map(j => side + f + j));
      give([list[i]]);
      for (let j = i + 1; j < 3; j++) {
        if (upper && upper.along < j) break;
        add(list[j], [0.05, 0.042, k < 3 ? 0.03 : 0.04][j]);
        give([list[j]]);
      }
      if (upper) joints.push({at: upper.o.clone().applyMatrix4(M[upper.bone]), r: 0.034, bones: []});
      else if (k < 3) {
        give(fingers);
        add(side + 'Middle1', 0.026);
        give(fingers.filter(f => /[1-3]$/.test(f)));
        add(side + 'Middle3', 0.014, true);
        joints.at(-1).at.lerp(joints.at(-2).at, 0.15);
      } else {
        give(toes.map(t => side + t));
        add(side + 'LongToe', 0.026, true);
      }
    }
    // Each bone goes with the last joint that asked for it.
    const seen = new Set();
    for (const j of [...joints].reverse()) j.bones = [...new Set(j.bones)].filter(b => !seen.has(b) && seen.add(b));
    const last = joints.at(-1);
    joints.at(-2).bones.push(...last.bones);
    last.bones = [];
    return joints;
  }

  // ---- Piece by piece ------------------------------------------------------------------------------
  // A shot into the ball at `x`, a resting point, breaks off what is there. `how`: see Shatter.hit
  crumble(x, way, how) {
    if (this.burst || this.home || this.shared.peeled.value > 0) return [];
    const pieces = this.shatter.hit(x, way, how ?? {});
    this.#loosen(pieces);
    return pieces;
  }
  // Loose pieces that something else made
  add(pieces) {
    this.#loosen(pieces);
  }
  #loosen(pieces) {
    if (pieces.length) this.scene.add(...pieces.flatMap(p => p.meshes));
    this.loose.push(...pieces);
    for (const p of pieces) this.#carryPiece(p);
  }
  // Whatever is still left of him flies apart. The limbs come off and break at their joints. `x` is where the shot went in.
  explode(way, x = V(0, 0.52, 0.2), fast = 1) {
    if (this.burst || this.home) return false;
    const {rig, mess, dice, shatter} = this,
      M = rig.matrices[rig.id.top],
      from = V(0, 0.56, 0).lerp(x, 0.35),
      much = shatter.left;
    for (let k = 1; k < 5; k++) {
      if (this.belt && k > 2) continue;
      if (k < 3)
        for (const j of [1, 3]) {
          const digit = (k - 1) * 4 + j;
          if (!this.cuts[4 + digit] && this.has(k, 3))
            this.sever(4 + digit, {limb: k, digit, along: 3.3 + dice()}, way, 1, true)?.chain.push(
              this.#outward(rig.where(sides[k - 1] + 'Hand'), 1.6 * fast),
              this.center,
            );
        }
      for (const along of k < 3 ? [2.1, 1.06, 0.24] : [1.05, 0.24]) {
        const piece = this.sever(k, {limb: k, along: along + (along > 1 ? (dice() - 0.5) * 0.16 : 0)}, way, 1, true);
        if (piece) for (const node of piece.chain.nodes) node.v.copy(this.#outward(node.p, (1.4 + 1.1 * dice()) * fast));
      }
    }
    this.#loosen(shatter.hitAll(from, way, fast));
    for (const p of this.loose)
      if (p instanceof Eyeball && p.cord) {
        p.snap(way);
        p.velocity.multiplyScalar(0.35).add(this.#outward(p.middle, 0.35));
      }
    this.burst = true;
    for (const m of [...this.whole, this.peel.deep, this.peel.hollow]) m.visible = false;
    if (this.stumps.belt) this.stumps.belt.visible = false;
    mess.burst(from.clone().applyMatrix4(M), way, much);
    return true;
  }
  // Away from the middle of him, that fast
  #outward(p, speed) {
    const {dice} = this;
    return p
      .clone()
      .sub(this.center)
      .normalize()
      .multiplyScalar(speed * (0.7 + 0.6 * dice()))
      .add(V((dice() - 0.5) * 0.6, 0.8 + 1.4 * dice(), (dice() - 0.5) * 0.6));
  }

  peelOff() {
    if (this.shared.peeled.value > 0 || this.belt || this.home) return false;
    this.ribbon.start();
    return true;
  }

  // Once the ball is bare, the peel of his arms and legs drops off in pieces.
  shedLimbs() {
    const now = this.shared.peeled.value;
    if (now <= 1) {
      this.shed = 0;
      return;
    }
    const spots = [0.12, 0.32, 0.52, 0.72, 0.9];
    while (this.shed < spots.length && (now - 1) * 1.1 > spots[this.shed]) {
      const f = spots[this.shed++];
      for (let k = 1; k < 5; k++) {
        const along = f * (k < 3 ? 2.9 : 2.6),
          i = min(2, Math.floor(along));
        if (this.cuts[k]?.along < along + 0.2) continue;
        const b = this.rig.bones[this.rig.id[limbBones(k)[i]]],
          axis = b.to.clone().sub(b.from),
          c = b.from.clone().addScaledVector(axis, along - i),
          out = V(0, 0.3, 1).addScaledVector(axis.normalize(), -axis.z).normalize(),
          x = c.clone();
        for (let q = 0; q < 40 && this.depthAt(x) > 0; q++) x.addScaledVector(out, 0.003);
        this.chips({x, way: out.clone().negate(), R: 0.05, R2: 0, i: 0, was: {x, R: 0, R2: 0}}, {name: 'shed', bone: b.i, limb: k}, V(0, 0, 0), 1, 0);
      }
    }
  }

  // ---- In two halves: the top crawls on, the legs run off --------------------------------------------
  // The cut leans toward his front, so that the top can slide off.
  halve(y, tilt, way) {
    if (this.belt) return false;
    const a = V(-sin(tilt), cos(tilt), 0.2).normalize(),
      o = V(0, y, 0);
    this.belt = {o, a};
    this.halves = new Halves(this, this.belt, way);
    this.legs = this.halves.legs;
    this.react('half', {p: o.clone().applyMatrix4(this.rig.matrices[this.rig.id.top])}, way);
    return true;
  }

  // A blade that goes through him along a plane (in the world) between two directions seen from the eye.
  slice(eye, from, to) {
    if (!this.on.slicing || this.home) return [];
    const n = from.clone().cross(to).normalize(),
      way = to.clone().sub(from).normalize(),
      seen = [];
    for (let i = 0; i <= 44; i++) {
      const d = from
          .clone()
          .lerp(to, i / 44)
          .normalize(),
        h = this.strike(eye, d);
      if (h && h.bone >= 0) seen.push({...h, d});
    }
    const by = new Map();
    for (const h of seen) {
      const k = h.digit ? 'd' + h.digit : h.limb ? 'l' + h.limb : 'ball';
      by.set(k, [...(by.get(k) ?? []), h]);
    }
    const done = [];
    if (!seen.length) return done;
    this.walker.stagger = min(1, this.walker.stagger + 0.7);
    for (const [k, list] of by) {
      if (k === 'ball') continue;
      const h = list[list.length >> 1],
        rest = n.clone().transformDirection(this.rig.matrices[h.bone].clone().invert()),
        s = this.site({limb: h.limb, digit: h.digit, along: h.along});
      if (rest.dot(s.a) < 0) rest.negate();
      if (rest.dot(s.a) < 0.22) continue;
      const tilt = rest.clone().divideScalar(rest.dot(s.a)).sub(s.a).clampLength(0, 1.1);
      if (this.sever(h.digit ? 4 + h.digit : h.limb, {limb: h.limb, digit: h.digit, along: h.along, tilt}, way, 0)) done.push(k);
    }
    const core = by.get('ball');
    if (core && core.length > 7) {
      const a = core[0].x,
        b = core[core.length - 1].x,
        wide = a.distanceTo(b),
        mid = a.clone().add(b).multiplyScalar(0.5),
        lean = Math.atan2((b.y - a.y) * Math.sign(b.x - a.x || 1), abs(b.x - a.x));
      if (!this.belt && wide > 0.4 && abs(lean) < 0.62 && mid.y < 0.665) {
        this.halve(clamp(mid.y - mid.x * Math.tan(lean), 0.47, 0.525), clamp(lean, -0.08, 0.08), way);
        done.push('half');
      } else {
        const h = core[core.length >> 1],
          w = this.open({x: a.clone(), to: b.clone(), way: h.way.clone(), R: 0.02, R2: 0.02, r: 0, r2: 0, hits: 2});
        done.push('slash');
        this.react('slash', {...h, a: core[0].p, b: core[core.length - 1].p}, way, w);
      }
    }
    this.shove(seen[seen.length >> 1].p, way.clone().multiplyScalar(1.1));
    return done;
  }

  // ---- Every frame -------------------------------------------------------------------------------------
  left(k) {
    const c = this.cuts[k];
    return !c ? 1 : clamp((c.along - 0.1) / 2.0) * 0.85;
  }
  step(dt, viewer) {
    const {rig, shared, walker} = this,
      mending = !!this.home, // being put back together
      whole = mending || this.apart.whole,
      legs = whole || !this.on.movement ? [1, 1] : this.belt && !this.halves.stands ? [0, 0] : [this.left(3), this.left(4)],
      ahead = this.burst ? 0 : walker.step(dt, {legs, arms: whole ? [1, 1] : [this.left(1), this.left(2)], cut: mending ? null : this.belt});
    this.travel(dt, ahead);
    rig.stand(this.base);
    rig.upload();
    this.center.copy(walker.center).applyMatrix4(this.base);
    if (this.burst && !this.home) this.center.y = -9;
    const balls = this.burst
      ? []
      : [
          {at: this.center, r: 0.285},
          ...['leftFoot', 'rightFoot'].filter((_, i) => !this.cuts[3 + i] && !this.belt).map(n => ({at: rig.where(n), r: 0.075})),
        ];
    shared.turnTop.value.setFromMatrix4(rig.matrices[rig.id.top]);
    this.wounds.forEach(w => {
      w.age = (w.age ?? 0) + dt;
      shared.woundAge.value[w.i] = this.home ? 9 * (1 - min(1, this.home.t * 2)) : w.age;
      const k = min(1, dt * 40);
      w.r += (w.R - w.r) * k;
      w.r2 += (w.R2 - w.r2) * k;
      shared.wounds.value.put(w.i, w.x.x, w.x.y, w.x.z, w.r);
      shared.woundWay.value.put(w.i, w.way.x, w.way.y, w.way.z, w.r2);
      if (w.to) shared.woundTo.value.put(w.i, w.to.x, w.to.y, w.to.z, 1);
      else shared.woundTo.value.put(w.i, 0, 0, 0, 0);
    });
    shared.woundCount.value = this.wounds.length;
    this.shatter.draw();
    const holes = this.wounds.length > 0 || shared.peeled.value > 0 || this.own.crumbled.value;
    this.peel.deep.visible = holes && !this.burst;
    if (holes && !this.burst) this.aimDeep();
    for (const p of [...this.loose]) {
      p.age += dt;
      if (this.home) {
        this.goHome(p);
        continue;
      }
      if (p.chain) {
        this.carry(p, dt, balls);
        p.chain.upload();
        p.deep.visible = holes;
        for (const e of p.ends) e.userData.put(p.chain.matrices[e.userData.bone]);
      } else if (p instanceof Eyeball) p.step(dt, viewer);
      else {
        p.lump.step(dt);
        if (p.kind !== 'chip' && this.on.splatter) wetGround(p, this.mess.juice);
        const lies = p.lump.still > 0.5;
        if (!lies || !p.lies) this.#carryPiece(p);
        p.lies = lies;
      }
    }
    this.ribbon?.step(dt);
    if (!this.kin) this.mess.step(dt);
    this.shedLimbs();
    this.halves?.step(dt);
    this.viewer = viewer;
    this.shatter.step();
    this.apart.step();
    this.slices.step(dt, viewer);
    for (const s of Object.values(this.stumps)) if (!s.userData.rides) s.userData.put(rig.matrices[s.userData.bone]);
    if (this.home) this.stepHome(dt);
    this.face.step(dt, viewer);
    this.round();
    this.zones.step(dt);
    this.marks?.step(dt);
    this.dress(dt);
    return ahead;
  }
  // Everything on a loose piece goes where the piece is.
  #carryPiece({lump, box, stubs = []}) {
    lump.pose?.(lump.matrix);
    box?.userData.put(lump.matrix);
    for (const stub of stubs) stub.userData.put(lump.matrix);
  }
  // A loose limb hangs next to him until physics is on. Then it falls, with the speed it had.
  carry(p, dt, balls) {
    const M = this.rig.matrices,
      off = p.site.a
        .clone()
        .transformDirection(M[p.site.bone])
        .multiplyScalar((p.site.digit ? 0.05 : 0.13) * ease(clamp(p.age / 0.25)));
    if (!p.site.digit) off.y -= 0.17 * ease(clamp(p.age / 0.5));
    if (p.hanging) off.y += max(0, ...p.joints().map(({at, r}) => ground(at.x + off.x, at.z + off.z) + r - at.y - off.y)); // never under the ground, or physics would throw it out
    if (p.hanging && !this.on.ragdoll) {
      p.chain.hang(M, off, p.joints());
      return;
    }
    if (p.hanging) {
      const {picture} = p.chain;
      p.hanging = false;
      p.chain = Object.assign(p.link(V(0, 0.5, 0).addScaledVector(off, 4), V(1.5, -1, 2.5), off), {picture});
    }
    p.chain.step(dt, balls);
  }
  // What shows, given the layers that are on
  dress(dt) {
    const {on, shared, peel, stumps, loose} = this,
      near = (uniform, goal, pace, close) => {
        uniform.value += (goal - uniform.value) * (1 - Math.exp(-dt * pace));
        if (abs(goal - uniform.value) < close) uniform.value = goal;
      };
    near(shared.layered, +on.depth, 16, 0.01);
    near(shared.drips, +on.splatter, 9, 0.01);
    near(shared.sunk, on.cap ? 0 : 0.05, this.filling ?? 13, 0.0004); // a cut fills up from the bottom
    const filled = shared.sunk.value < 0.0496,
      hollow = shared.sunk.value > 0;
    peel.hollow.visible = hollow && !this.burst;
    for (const [id, stump] of Object.entries(stumps)) if (id !== 'belt') stump.visible = filled && !stump.userData.hidden;
    for (const p of loose)
      if (p.chain) {
        p.hollow.visible = hollow;
        for (const end of p.ends) end.visible = filled;
      }
  }
  reassemble() {
    if (this.home || !(this.loose.length || this.wounds.length || this.belt || this.shared.peeled.value)) return;
    this.ribbon.goHome();
    this.mess.settle();
    this.face.feel('heal');
    this.home = {
      t: 0,
      from: new Map(this.loose.map(p => [p, p.chain ? p.chain.matrices.map(m => m.clone()) : (p.lump ?? p).matrix.clone()])),
      wounds: this.wounds.map(w => [w.R, w.R2]),
    };
  }
  goHome(p) {
    if (p instanceof Eyeball) {
      const k = ease(clamp(this.home.t / 0.8)),
        M = this.rig.matrices[this.rig.id.top];
      const {at} = eyeList[p.i],
        goal = M.clone()
          .multiply(new T.Matrix4().makeTranslation(...at))
          .multiply(new T.Matrix4().setFromMatrix3(this.eyes.looks[p.i].value))
          .multiply(new T.Matrix4().makeTranslation(...at.clone().negate()));
      p.rope.visible = p.flesh.visible = false;
      p.home(toward(p.matrix.copy(this.home.from.get(p)), goal, k, at, 0.35 * sin(PI * k)));
      return;
    }
    const k = ease(clamp((this.home.t - 0.05 * (p.age % 0.8)) / 0.8)),
      arc = 0.35 * sin(PI * k) * (1 - k * 0.4),
      from = this.home.from.get(p),
      M = this.rig.matrices;
    if (p.chain) {
      p.chain.matrices.forEach((m, i) => toward(m.copy(from[i]), M[i], k, this.rig.bones[i].from, arc));
      p.chain.upload();
      for (const e of p.ends) e.userData.put(p.chain.matrices[e.userData.bone]);
    } else {
      toward(p.lump.matrix.copy(from), M[p.bone === 'top' ? this.rig.id.top : p.bone], k, p.lump.middle, arc);
      this.#carryPiece(p);
    }
  }
  stepHome(dt) {
    const h = this.home;
    h.t += dt;
    const k = clamp((h.t - 0.55) / 0.4);
    this.wounds.forEach((w, i) => {
      w.R = h.wounds[i][0] * (1 - k);
      w.R2 = h.wounds[i][1] * (1 - k);
    });
    if (h.t > 1.0) {
      this.walker.stiff = false;
      this.restore();
      this.walker.squash.velocity -= 1.2;
      this.walker.stagger = 0.4;
      Object.assign(this.face.mood, {kind: 'shock', since: 1.45});
    }
  }
  round() {
    // the shapes that darken what's next to them
    const {rig, shared} = this;
    let i = 0;
    if (this.burst) {
      shared.lumpFrom.value.fill(0);
      shared.lumpTo.value.fill(0);
      this.blockers.forEach(b => b.set(0, 9, 0, 0));
      return;
    }
    const put = (a, b, r, s) => {
      shared.lumpFrom.value.put(i, a.x, a.y, a.z, r);
      shared.lumpTo.value.put(i++, b.x, b.y, b.z, s);
    };
    put(rig.where('hips').add(V(0, 0.06, 0)), rig.where('top'), 0.26, 0.25);
    for (let k = 1; k < 5; k++)
      limbBones(k)
        .slice(0, 2)
        .forEach((n, j) => {
          if (this.cuts[k]?.along < j + 0.5 || (this.belt && k > 2)) return put(V(), V(), 0, 0);
          put(rig.where(n), rig.where(n, 'to'), [0.05, 0.042][j], [0.044, 0.036][j]);
        });
    while (i < 12) put(V(), V(), 0, 0);
    // The ground is darker right under everything that is close to it.
    const near = [[this.center, 0.27]],
      add = (p, r) => near.push([p, r]),
      {legs} = this,
      legged = legs?.rig ?? rig;
    for (const [k, side] of sides.entries()) {
      if (!this.cuts[3 + k])
        add(
          legged
            .where(side + 'Foot')
            .add(legged.where(side + 'LongToe'))
            .multiplyScalar(0.5),
          0.085,
        );
      if (!this.cuts[1 + k]) add(rig.where(side + 'Middle1'), 0.062);
    }
    if (legs) add(legs.rig.where('hips'), 0.25);
    this.blockers.forEach((b, j) => {
      const [p, r] = near[j] ?? [V(0, 9, 0), 0];
      b.set(p.x, p.y, p.z, r);
    });
  }
}
