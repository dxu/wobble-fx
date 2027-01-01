import * as T from 'three';
import {genInsideBox, genPeel} from './body.mjs';
import {heart} from './cracks.mjs';
import {ground} from './forest.mjs';
import {eyes as eyeList} from './parts.mjs';
import {genBonePicture, writeBones} from './rig.mjs';
import {Solid} from './solid.mjs';
import {Tumble} from './tumble.mjs';

// A big loose part of him that falls in one piece, such as a slice, or everything that hung on a piece that is gone.
// It keeps whatever sits on it: eyes with their lids, teeth, his stem, and the ends of his limbs.
const {min, max, sin, cos, sqrt, cbrt} = Math,
  V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z),
  up = V(0, 1, 0);
export const round = 0.285; // how far his skin is from his middle

// A copy of something on his face, with uniforms of its own
export function copyRider(source, uniforms) {
  const mesh = source.clone();
  mesh.material = source.material.clone();
  mesh.customDepthMaterial = source.customDepthMaterial.clone();
  mesh.material.uniforms = mesh.customDepthMaterial.uniforms = {...source.material.uniforms, ...uniforms};
  mesh.visible = true;
  return mesh;
}
// Spots all over the part of him that `holds` says yes to
export function spotsInside(orange, holds, step = 0.032) {
  const spots = [],
    p = V();
  for (let z = -0.32; z <= 0.32; z += step)
    for (let y = -0.32; y <= 0.32; y += step)
      for (let x = -0.32; x <= 0.32; x += step) if (holds(p.set(x, y, z).add(heart)) && orange.depthAt(p) > 0) spots.push(p.clone());
  return spots;
}
// The box in which a shader looks for that part. If it isn't what stands on his legs, it needs a picture of its own.
export function genPartBox(spots, shared, own, his = false) {
  const low = V(9, 9, 9),
    high = V(-9, -9, -9);
  for (const p of spots) {
    low.min(p);
    high.max(p);
  }
  const box = genInsideBox(
    new T.Matrix4().makeTranslation(...low.clone().lerp(high, 0.5)),
    high.clone().sub(low).multiplyScalar(0.5).addScalar(0.022),
    shared,
    own,
    {part: 0, shard: true, mapped: true},
  );
  if (!his) {
    const span = max(...high.clone().sub(low)) + 0.06,
      solid = (box.userData.solid = new Solid(
        {...shared, ...own},
        {
          span,
          low: low
            .clone()
            .lerp(high, 0.5)
            .subScalar(span / 2),
          n: 80,
        },
      ));
    solid.wear(own);
  }
  box.clear(); // its peel casts its shadow
  box.renderOrder = 1;
  return box;
}
export const floor = p => ({deep: ground(p.x, p.z) + 0.002 - p.y, out: up, grip: 0.7});

// `own`: the uniforms that say which part this is. `holds`: whether a resting point belongs to it. `edge`: extra points on
// its flat or torn sides, which it lands on. `surfaces`: gives everything it can bump into. `viewer`: gives who its eyes follow.
export function genChunk(orange, {kind, own, holds, edge = [], limbs = [], stem = false, velocity, whirl, surfaces, viewer}) {
  const {rig, shared, sheets, geometry, eyes, lids, teeth, greens, cuts} = orange,
    top = rig.matrices[rig.id.top].clone(),
    back = top.clone().invert(),
    start = rig.matrices.map(m => m.clone()),
    picture = genBonePicture(rig.bones.length),
    turnTop = {value: new T.Matrix3()};
  const uniforms = {...shared, bones: {value: picture}},
    inside = spotsInside(orange, holds),
    box = genPartBox(inside, uniforms, own),
    meshes = [box, genPeel(geometry, uniforms, sheets, own).mesh],
    looking = [],
    ride = (source, more = {}) => meshes.push(copyRider(source, {...own, bones: {value: picture}, turnTop, ...more}));
  eyeList.forEach(({at}, i) => {
    if (!holds(at) || orange.eyeGone[i]) return;
    const look = {value: eyes.looks[i].value.clone()};
    ride(eyes.meshes[i], {look});
    looking.push({at, look});
    for (const k of [2 * i, 2 * i + 1]) if (lids[k].visible) ride(lids[k]);
  });
  const mine = teeth.userData.teeth.filter(({at, id}) => holds(at) && !((shared.teethGone.value >> id) & 1));
  if (mine.length) ride(teeth, {teethGone: {value: ~mine.reduce((bits, {id}) => bits | (1 << id), 0)}});
  if (stem) ride(greens);
  for (const k of limbs)
    if (cuts[k]) {
      const {r, bone} = cuts[k],
        cap = genInsideBox(orange.frame(cuts[k]), V(r, r, 0.052), shared, own, {part: orange.partOf[bone], limb: k});
      cap.userData.shift = start[bone].clone();
      meshes.push(cap);
    }

  const middle = inside.reduce((sum, p) => sum.add(p), V()).divideScalar(inside.length),
    size = cbrt(inside.length) * 0.02,
    points = [...genSkin().filter(holds), ...edge],
    one = V(1, 1, 1);
  const body = new Tumble({points, middle, size, matrix: top, velocity, whirl}),
    rigid = to => to.compose(body.at, body.turn, one),
    from = rigid(new T.Matrix4()).invert(),
    move = new T.Matrix4(),
    bones = start.map(m => m.clone());
  const lump = {
    body,
    middle,
    matrix: top.clone(),
    landed: false,
    wait: 0,
    step(dt) {
      body.step(dt, surfaces());
      lump.wait = max(0, lump.wait - dt);
      if (body.bump > 0.9 && !lump.wait) {
        Object.assign(lump, {landed: true, wait: 0.14});
        if (body.bump > 1.3)
          orange.mess.thud(
            body.points.map(p => body.spot(p)).reduce((a, b) => (b.y - ground(b.x, b.z) < a.y - ground(a.x, a.z) ? b : a)),
            min(0.55, body.bump / 6),
          );
      }
      lump.matrix.multiplyMatrices(rigid(move).multiply(from), top);
    },
    push(v) {
      body.velocity.addScaledVector(v, 0.5);
      body.whirl.add(V(v.z, 0, -v.x).multiplyScalar(2));
    },
    // From where he was when it came loose, every bone moves along with it. So nothing on his face jumps.
    pose(M) {
      move.copy(M).multiply(back);
      bones.forEach((bone, i) => bone.multiplyMatrices(move, start[i]));
      writeBones(picture, bones);
      turnTop.value.setFromMatrix4(M);
      for (const {userData} of meshes) if (userData.shift) userData.put(new T.Matrix4().multiplyMatrices(move, userData.shift));
      for (const {at, look} of looking) watch(at, look, M, viewer());
    },
  };
  return {kind, lump, meshes, box, picture, solid: box.userData.solid, size: size * 1.6, bone: 'top', age: 0};
}
// Points spread evenly over his skin
function genSkin(count = 150) {
  return Array.from({length: count}, (_, i) => {
    const y = 1 - (2 * (i + 0.5)) / count,
      r = sqrt(1 - y * y);
    return V(cos(i * 2.39996) * r, y, sin(i * 2.39996) * r)
      .multiplyScalar(round + 0.006)
      .add(heart);
  });
}
// A loose eye keeps looking at you, as far as it can turn.
function watch(at, look, M, viewer) {
  if (!viewer) return;
  const way = viewer.clone().applyMatrix4(new T.Matrix4().copy(M).invert()).sub(at).normalize(),
    ahead = V(0, 0, 1),
    off = ahead.angleTo(way);
  if (off > 0.62)
    way
      .copy(ahead)
      .lerp(way, 0.62 / off)
      .normalize();
  const {elements: e} = look.value;
  look.value.setFromMatrix4(new T.Matrix4().lookAt(V(e[6], e[7], e[8]).lerp(way, 0.1).normalize(), V(), up));
}
