// His skeleton: 50 bones. Every pose starts from the resting one, where he stands with his arms out.
import * as T from 'three';

export class Rig {
  constructor(bones) {
    this.bones = bones.map((b, i) => ({...b, i, from: new T.Vector3(...b.from), to: new T.Vector3(...b.to)}));
    this.id = Object.fromEntries(bones.map((b, i) => [b.name, i]));
    this.turns = bones.map(() => new T.Quaternion()); // each bone's own turn, about the axes of the resting body
    this.world = bones.map(() => new T.Quaternion());
    this.local = bones.map(() => new T.Matrix4()); // from the resting pose to the pose now, where he stands at the middle of the world
    this.matrices = bones.map(() => new T.Matrix4()); // the same, once he stands where he is
    this.sizes = bones.map(() => new T.Vector3(1, 1, 1));
    this.root = new T.Vector3();
    this.picture = genBonePicture(bones.length);
  }
  reset() {
    for (const q of this.turns) q.identity();
    for (const s of this.sizes) s.set(1, 1, 1);
    this.root.set(0, 0, 0);
  }
  solve(from = 0) {
    for (let i = from; i < this.bones.length; i++) {
      const b = this.bones[i],
        up = b.parent;
      if (up < 0) {
        this.world[i].copy(this.turns[i]);
        at.copy(b.from).add(this.root);
      } else {
        this.world[i].multiplyQuaternions(this.world[up], this.turns[i]);
        at.copy(b.from).applyMatrix4(this.local[up]);
      }
      this.local[i].compose(at, this.world[i], this.sizes[i]).multiply(back.makeTranslation(-b.from.x, -b.from.y, -b.from.z));
    }
  }
  // Turns one bone so that it stands as `turn` in the world, and brings along what hangs from it.
  set(name, turn) {
    const i = this.id[name],
      up = this.bones[i].parent;
    this.turns[i].copy(turn);
    if (up >= 0) this.turns[i].premultiply(back4.copy(this.world[up]).invert());
    this.solve(i);
  }
  // Points a bone along `way`, with the side that faced `was` in the resting pose now facing `now`.
  aim(name, way, was, now) {
    const b = this.bones[this.id[name]];
    this.set(name, frame(way, now).multiply(frame(b.to.clone().sub(b.from), was).invert()));
  }
  stand(place) {
    this.local.forEach((m, i) => this.matrices[i].multiplyMatrices(place, m));
  }
  spot(name, end = 'from') {
    const b = this.bones[this.id[name]];
    return b[end].clone().applyMatrix4(this.local[b.i]);
  } // before he is put in his place
  where(name, end = 'from') {
    const b = this.bones[this.id[name]];
    return b[end].clone().applyMatrix4(this.matrices[b.i]);
  }
  upload() {
    writeBones(this.picture, this.matrices);
  }
}
const at = new T.Vector3(),
  back = new T.Matrix4(),
  back4 = new T.Quaternion();
function frame(x, y) {
  const u = x.clone().normalize(),
    w = y.clone().addScaledVector(u, -y.dot(u)).normalize();
  return new T.Quaternion().setFromRotationMatrix(back.makeBasis(u, w, u.clone().cross(w)));
}

// Bones travel to the graphics chip as a small picture, one row for each.
export function genBonePicture(count) {
  const t = new T.DataTexture(new Float32Array(16 * count), 4, count, T.RGBAFormat, T.FloatType);
  t.needsUpdate = true;
  return t;
}
export function writeBones(picture, matrices) {
  const d = picture.image.data;
  matrices.forEach((m, i) => {
    const e = m.elements;
    for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) d[16 * i + 4 * r + c] = e[4 * c + r];
  });
  picture.needsUpdate = true;
}
export const boneCode = `uniform highp sampler2D bones; in vec4 bone, weight;
mat4 boneNow(float i) {
  int y = int(i + .5);
  return transpose(mat4(texelFetch(bones, ivec2(0, y), 0), texelFetch(bones, ivec2(1, y), 0), texelFetch(bones, ivec2(2, y), 0), vec4(0., 0., 0., 1.)));
}
mat4 posed() { return boneNow(bone.x) * weight.x + boneNow(bone.y) * weight.y + boneNow(bone.z) * weight.z + boneNow(bone.w) * weight.w; }`;
