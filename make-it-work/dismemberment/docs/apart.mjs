import * as T from 'three';
import {genPeel} from './body.mjs';
import {copyRider, genPartBox, spotsInside} from './chunk.mjs';
import {heart} from './cracks.mjs';
import {copyPiece, genPieceUniforms} from './piece.mjs';
import {genBonePicture, writeBones} from './rig.mjs';
import {cuts as slices} from './slices.mjs';

// He floats apart, so that you can see what he is made of, and closes up again. Nothing breaks: every piece hangs next to
// the place where it belongs, and moves along with him.
//   layers  the top of his head lifts off, first the peel and under it the pulp, like the lids of two pots
//   all     every piece he can break into, with his limbs and his face
const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z),
  lift = {peel: V(0, 0.27, -0.02), pulp: V(0, 0.12, 0)},
  offset = new T.Matrix4(),
  place = new T.Matrix4();

export class Apart {
  constructor(orange) {
    Object.assign(this, {orange, amount: 0, floats: [], limbs: [], whole: false});
  } // `amount`: 0 closed, 1 fully apart

  start(what) {
    if (this.floats.length) return;
    const {orange} = this,
      {shatter, rig, scene, eyes, lids, teeth, greens, cuts} = orange,
      whole = what === 'all',
      {bare, gone} = shatter;
    this.was = {bare: [...bare], gone: [...gone], crumbled: orange.own.crumbled.value};
    this.whole = whole;
    const lid = whole ? null : this.#liftLids();
    if (whole)
      for (let k = 1; k < 5; k++)
        if (!cuts[k]) {
          const piece = orange.sever(k, {limb: k, along: 0.24}, V(), 1, true);
          if (!piece) continue;
          orange.loose.splice(orange.loose.indexOf(piece), 1); // it doesn't fall
          this.limbs.push({k, piece, way: k < 3 ? piece.site.a.clone().multiplyScalar(0.3) : V()}); // his legs keep standing
        }
    if (whole)
      for (const cell of shatter.here) {
        const {box, meshes, picture, solid} = shatter.genPiece(cell, bare[cell.i] ? 2 : 0);
        this.#float(meshes, cell.middle.clone().sub(heart).multiplyScalar(0.85), {box, picture, solid});
      }
    // What sits on him goes along.
    const ride = (sources, way, own = {}) => {
      const picture = genBonePicture(rig.bones.length);
      this.#float(
        sources.map(source => copyRider(source, {...own, bones: {value: picture}})),
        way,
        {picture},
      );
      for (const source of sources) source.visible = false;
    };
    if (whole) {
      eyes.meshes.forEach((eye, i) => {
        if (eye.visible)
          ride(
            [eye, lids[2 * i], lids[2 * i + 1]].filter(mesh => mesh.visible),
            V(i ? -0.09 : 0.09, 0.13, 0.23).multiplyScalar(1.05),
          );
      });
      if (teeth.visible) ride([teeth], V(0, 0, 0.26));
    }
    if (greens.visible) ride([greens], whole ? V(0, 0.25, 0) : lift.peel, lid ?? {});
    if (whole) {
      bare.fill(true, 0, shatter.cracks.cells.length);
      gone.fill(true, 0, shatter.cracks.cells.length);
      shatter.changed();
    }
    scene.add(...this.floats.flatMap(({meshes}) => meshes));
    this.step();
  }
  // His head is cut flat above his eyes, once through the peel and once through the pulp.
  #liftLids() {
    const {orange} = this,
      {rig, shared, sheets, geometry} = orange,
      brow = slices.brow,
      above = p => brow.x * p.x + brow.y * p.y + brow.z * p.z > brow.w;
    const wear = (own, side, only = 0) => {
      own.facet.value.take(0, brow.clone().multiplyScalar(-side));
      own.facets.value = 1;
      own.clean.value = true;
      own.only.value = only;
      return own;
    };
    for (const [name, only] of [
      ['peel', 1],
      ['pulp', 2],
    ]) {
      const own = wear(copyPiece(orange.own, genPieceUniforms()), 1, only),
        picture = genBonePicture(rig.bones.length),
        uniforms = {...shared, bones: {value: picture}},
        box = genPartBox(spotsInside(orange, above), uniforms, own);
      this.#float(only === 1 ? [box, genPeel(geometry, uniforms, sheets, own).mesh] : [box], lift[name], {box, picture, solid: box.userData.solid});
    }
    const lid = wear(copyPiece(orange.own, genPieceUniforms()), 1);
    // What stays on his legs is only filled in right under the cut, so that his mouth stays open.
    const under = p => brow.w - (brow.x * p.x + brow.y * p.y + brow.z * p.z),
      box = genPartBox(
        spotsInside(orange, p => under(p) > 0 && under(p) < 0.035),
        shared,
        wear(orange.own, -1),
        true,
      );
    this.#float([box], V(), {box});
    return lid;
  }
  #float(meshes, way, more) {
    this.floats.push({meshes, way, ...more});
  }

  step() {
    if (!this.floats.length) return;
    const {
        orange: {rig},
        amount,
      } = this,
      top = rig.matrices[rig.id.top],
      up = this.whole ? 0.15 * amount : 0,
      at = V();
    for (const {way, picture, box} of this.floats) {
      at.copy(way)
        .multiplyScalar(amount)
        .transformDirection(top)
        .multiplyScalar(way.length() * amount);
      offset.makeTranslation(at.x, at.y + up, at.z);
      if (picture)
        writeBones(
          picture,
          rig.matrices.map(m => new T.Matrix4().multiplyMatrices(offset, m)),
        );
      box?.userData.put(place.multiplyMatrices(offset, top));
    }
    for (const {
      k,
      piece: {chain, ends, site},
      way,
    } of this.limbs) {
      const {bone} = site;
      at.copy(way)
        .transformDirection(rig.matrices[bone])
        .multiplyScalar(way.length() * amount);
      chain.hang(rig.matrices, at.setY(at.y + (k < 3 ? up : 0)));
      chain.upload();
      for (const end of ends) end.userData.put(chain.matrices[end.userData.bone]);
    }
  }

  // Closed again: everything is as it was.
  end() {
    if (!this.floats.length) return;
    const {orange, was} = this,
      {shatter, scene, own, cuts, stumps, eyes, lids, teeth, greens} = orange;
    for (const {meshes, picture, solid} of this.floats) {
      for (const mesh of meshes) {
        scene.remove(mesh);
        mesh.material.dispose();
      }
      picture?.dispose();
      if (solid && !solid.kept) solid.dispose();
    }
    for (const {k, piece} of this.limbs) {
      for (const mesh of piece.meshes) scene.remove(mesh);
      scene.remove(stumps[k]);
      delete stumps[k];
      delete cuts[k];
      own.cutWay.value.put(k, 0, 0, 0, 0);
    }
    Object.assign(this, {floats: [], limbs: [], amount: 0, whole: false});
    own.facets.value = 0;
    own.clean.value = false;
    was.bare.forEach((lost, i) => {
      shatter.bare[i] = lost;
      shatter.gone[i] = was.gone[i];
    });
    shatter.changed();
    own.crumbled.value = was.crumbled;
    eyes.meshes.forEach((eye, i) => {
      eye.visible = !orange.eyeGone[i];
      lids[2 * i].visible = lids[2 * i + 1].visible = !shatter.bare[shatter.eyeCells[i].lids.i];
    });
    teeth.visible = true;
    greens.visible = !shatter.stemGone;
  }
}
