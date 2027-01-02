import * as T from 'three';
import {genInsideBox, genPeel} from './body.mjs';
import {floor, genChunk, round} from './chunk.mjs';
import {heart} from './cracks.mjs';
import {genDice} from './dice.mjs';
import {genDamage} from './inside.mjs';
import {Lump} from './loose.mjs';
import {castShade, eyes as eyeList} from './parts.mjs';
import {copyPiece, genPieceUniforms, withoutLimbs} from './piece.mjs';
import {genBonePicture, writeBones} from './rig.mjs';
import {Solid} from './solid.mjs';

// He breaks down piece by piece. A shot takes off the peel first and then the pulp under it. Whatever
// no longer hangs on to the rest of him falls off too, and what sat on a piece goes with it.
const {min, max} = Math,
  V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);

export class Shatter {
  // `cracks` says where he can break. All oranges can share one.
  constructor(orange, cracks) {
    Object.assign(this, {orange, cracks, dice: genDice(23)});
    const {grid, low, span} = cracks,
      {goneMap, goneAt} = orange.own;
    this.map = this.#genMap();
    this.bytes = this.map.image.data;
    goneMap.value = this.map;
    goneAt.value.set(...low, span);
    // His peel's shader can draw the cracks from the middles of the pieces.
    const middles = new Float32Array(cracks.cells.length * 4);
    cracks.cells.forEach(({at}, i) => middles.set([at.x, at.y, at.z, 1], 4 * i));
    orange.shared.seedMap.value = Object.assign(new T.DataTexture(middles, cracks.cells.length, 1, T.RGBAFormat, T.FloatType), {needsUpdate: true});
    // What sits on which piece
    const holds = (x, y, z) => cracks.cellAt(V(x, y, z)),
      {rig, teeth} = orange;
    this.eyeCells = eyeList.map(({at, r}) => ({lids: cracks.cellAt(at), root: holds(at.x * 0.9, at.y, at.z - r * 0.8)}));
    this.toothCells = teeth.userData.teeth.map(tooth => ({tooth, cell: cracks.cellAt(tooth.at)}));
    this.stemCell = holds(0, 0.85, 0);
    // Counted from 0, unlike the limbs in monster.mjs
    this.limbCells = ['leftUpper', 'rightUpper', 'leftThigh', 'rightThigh'].map(name => {
      const {from, to} = rig.bones[rig.id[name]];
      return cracks.cellAt(from.clone().lerp(to, 0.06));
    });
    this.reset();
  }
  #genMap() {
    const {grid} = this.cracks;
    return Object.assign(new T.Data3DTexture(new Uint8Array(grid ** 3 * 2), grid, grid, grid), {
      format: T.RGFormat,
      minFilter: T.LinearFilter,
      magFilter: T.LinearFilter,
      unpackAlignment: 1,
    });
  }
  // Whole again
  reset() {
    this.dice = genDice(23);
    this.bare = this.cracks.cells.map(() => false); // which cells lost their peel
    this.gone = this.cracks.cells.map(() => false); // and which are gone altogether
    this.drawn = {bare: [...this.bare], gone: [...this.gone]}; // as his shaders know them
    this.orange.solid?.touch();
    this.stemGone = false;
    this.unsupported = false; // whether something hangs in the air that should fall
    this.dirty = false;
    this.version = (this.version ?? 0) + 1;
    this.orange.own.crumbled.value = false;
    for (const {material} of this.orange.eyes.meshes) material.uniforms.pulled.value = 0;
  }
  // How much of the ball is left, from 1 to 0
  get left() {
    return this.here.reduce((sum, {share}) => sum + share, 0);
  }
  // The pieces that are still on. Once he is cut in two, only those of the upper half.
  get here() {
    const {
      gone,
      cracks,
      orange: {belt},
    } = this;
    return cracks.cells.filter(({i, middle}) => !gone[i] && !(belt && middle.clone().sub(belt.o).dot(belt.a) < 0));
  }
  isGone(x) {
    return this.orange.own.crumbled.value && this.gone[this.cracks.cellAt(x).i];
  }
  // Whether a corner of the peel is close enough to a missing piece to look into him from there
  isOpen(x) {
    return this.bytes[this.cracks.spot(x) * 2] > 60;
  }

  // ---- A shot ---- into `x`, a resting point. `way`: where it was going, in the world. Gives the pieces it broke off.
  // `reach`: how far around it pieces still feel it, in meters. `deep`: 1 only takes peel, 2 takes the pulp as well,
  // and without it that depends on whether there is still peel. `spared` says which pieces stay on.
  hit(x, way, {reach = 0.075, deep = 0, fast = 1, most = 3, spared = () => false} = {}) {
    const {cracks, bare} = this,
      first = cracks.cellAt(x),
      whole = deep ? deep > 1 : bare[first.i] || !first.outside;
    const near = this.here.filter(
      cell => (cell === first || cell.at.distanceTo(x) < reach + 0.02) && (whole || (cell.outside && !bare[cell.i])) && !spared(cell),
    );
    const from = x.clone().lerp(heart, 0.45);
    return this.#breakOff(
      near
        .sort((a, b) => a.at.distanceToSquared(x) - b.at.distanceToSquared(x))
        .slice(0, most)
        .map(cell => ({cell, only: whole ? 0 : 1})),
      {from, way, fast},
    );
  }
  // Everything that is still there
  hitAll(from, way, fast) {
    return this.#breakOff(
      this.here.map(cell => ({cell, only: 0})),
      {from, way, fast},
    );
  }

  #breakOff(list, push) {
    const pieces = [],
      {bare, gone, cracks, orange} = this;
    if (!list.length) return pieces;
    const loosen = (cell, only, push) => {
      this.#dropLimbs(cell, only, push);
      if (cell.outside && !bare[cell.i] && only !== 1 && this.dice() < 0.5) {
        pieces.push(this.genPiece(cell, 1, push), this.genPiece(cell, 2, push));
      } // the peel comes loose from it
      else pieces.push(this.genPiece(cell, only || (bare[cell.i] ? 2 : 0), push));
      bare[cell.i] = true;
      if (only !== 1) gone[cell.i] = true;
    };
    for (const {cell, only} of list) loosen(cell, only, push);
    this.unsupported = true;
    pieces.push(...this.#letFall(push, loosen), ...this.#dropParts(push));
    this.changed();
    return pieces;
  }
  // Something is missing now that wasn't before.
  changed() {
    this.orange.own.crumbled.value = this.dirty = true;
    this.version++;
  }
  // Whatever no longer touches the rest of him falls: little pieces by themselves, and a big group as one chunk.
  #letFall(push, loosen) {
    const {orange, cracks, bare, gone} = this,
      made = [];
    if (!orange.on.support) return made;
    for (let [, ...islands] = this.groups; islands.length; [, ...islands] = this.groups)
      for (const {cells} of islands) {
        if (cells.reduce((sum, {share}) => sum + share, 0) > 0.08) made.push(this.#genGroup(cells, push));
        else for (const cell of cells) loosen(cell, 0, {...push, fast: 0.12});
      }
    this.unsupported = false;
    return made;
  }
  step() {
    if (!this.unsupported || !this.orange.on.support || this.orange.home || this.orange.burst) return;
    const push = {from: heart.clone(), way: V(), fast: 0.12},
      pieces = [];
    pieces.push(
      ...this.#letFall(push, (cell, only, push) => {
        this.#dropLimbs(cell, only, push);
        pieces.push(this.genPiece(cell, this.bare[cell.i] ? 2 : 0, push));
        this.bare[cell.i] = this.gone[cell.i] = true;
      }),
      ...this.#dropParts(push),
    );
    if (!pieces.length) return;
    this.orange.add(pieces);
    this.changed();
  }
  // Many pieces that still hold together, with everything that sits on them
  #genGroup(cells, {way}) {
    const {orange, cracks, bare, gone, dice} = this,
      {own: his, eyes, lids, teeth, greens, shared} = orange,
      mine = new Set(cells.map(({i}) => i)),
      holds = p => mine.has(cracks.cellAt(p).i),
      wild = () => dice() - 0.5;
    for (const cell of cells) this.#dropLimbs(cell, 0, {way});
    const own = withoutLimbs(copyPiece(his, genPieceUniforms())),
      map = this.#genMap(),
      others = gone.map((_, i) => !mine.has(i));
    cracks.paint(
      others.map((lost, i) => lost || bare[i]),
      map.image.data,
      0,
      2,
    );
    cracks.paint(others, map.image.data, 1, 2);
    map.needsUpdate = true;
    own.crumbled.value = true;
    own.goneMap.value = map;
    own.goneAt.value.copy(his.goneAt.value);
    const stem = mine.has(this.stemCell.i) && !this.stemGone,
      chunk = genChunk(orange, {
        kind: 'chunk',
        own,
        holds,
        stem,
        limbs: [1, 2, 3, 4].filter(k => orange.cuts[k] && mine.has(this.limbCells[k - 1].i)),
        edge: cells.flatMap(({i, corners}) => corners[bare[i] ? 2 : 0]),
        velocity: V(0.1 + wild() * 0.1, 0.1, 0.85)
          .transformDirection(orange.rig.matrices[orange.rig.id.top])
          .multiplyScalar(0.75)
          .addScaledVector(way, 0.2),
        whirl: V(1.4, wild(), wild()).transformDirection(orange.rig.matrices[orange.rig.id.top]).multiplyScalar(1.8),
        viewer: () => orange.viewer,
        surfaces: () => (orange.burst ? [floor] : [floor, this.#genRest()]),
      });
    // On him, all of that is gone.
    this.eyeCells.forEach(({root}, i) => {
      if (!mine.has(root.i) || orange.eyeGone[i]) return;
      orange.eyeGone[i] = true;
      eyes.meshes[i].visible = lids[2 * i].visible = lids[2 * i + 1].visible = false;
    });
    for (const {tooth, cell} of this.toothCells) if (mine.has(cell.i)) shared.teethGone.value |= 1 << tooth.id;
    if (stem) {
      this.stemGone = true;
      greens.visible = false;
    }
    for (const {i} of cells) bare[i] = gone[i] = true;
    return Object.assign(chunk, {map});
  }
  // What is left of him, as something to bump into
  #genRest() {
    const {
        orange: {rig},
        cracks,
        gone,
      } = this,
      M = rig.matrices[rig.id.top],
      back = M.clone().invert(),
      x = V();
    return p => {
      x.copy(p).applyMatrix4(back);
      if (x.distanceTo(heart) > round || gone[cracks.cellAt(x).i]) return null;
      return {
        deep: 0.012,
        out: x
          .sub(heart)
          .normalize()
          .lerp(V(0, 1, 0), 0.6)
          .normalize()
          .transformDirection(M)
          .clone(),
        grip: 0.1,
      };
    };
  }
  // The pieces that still hang together, as groups. The first one is the part his legs carry, or else the biggest one.
  get groups() {
    const {
        here,
        gone,
        orange: {cuts, belt},
      } = this,
      seen = new Set(),
      groups = [],
      on = new Set(here);
    for (const cell of here) {
      if (seen.has(cell)) continue;
      const cells = [cell];
      seen.add(cell);
      for (const next of cells)
        for (const other of next.beside)
          if (!gone[other.i] && !seen.has(other) && on.has(other)) {
            seen.add(other);
            cells.push(other);
          }
      groups.push({
        cells,
        weight:
          cells.reduce((sum, {share}) => sum + share, 0) + [2, 3].filter(k => !cuts[k + 1] && !belt && cells.includes(this.limbCells[k])).length,
      });
    }
    return groups.sort((a, b) => b.weight - a.weight);
  }
  // An arm or a leg falls off when the piece it grew out of goes.
  #dropLimbs(cell, only, {way}) {
    const {orange, dice} = this;
    if (only === 1) return;
    this.limbCells.forEach((holder, i) => {
      if (holder !== cell || orange.cuts[i + 1]?.along <= 0.27 || (orange.belt && i > 1)) return;
      const piece = orange.sever(i + 1, {limb: i + 1, along: 0.24}, way.clone().multiplyScalar(0.4), 1, true);
      if (piece) for (const node of piece.chain.nodes) node.v.multiplyScalar(0.35 + 0.3 * dice());
    });
  }
  // His eyes, teeth and stem go with what they sit on.
  #dropParts({way}) {
    const {orange, bare, gone, dice} = this,
      {rig, shared, lids, eyes, mess} = orange,
      M = rig.matrices[rig.id.top],
      pieces = [];
    this.eyeCells.forEach((cell, i) => {
      if (bare[cell.lids.i]) {
        lids[2 * i].visible = lids[2 * i + 1].visible = false;
        eyes.meshes[i].material.uniforms.pulled.value = 1;
      } // now light reaches all of the eye
      if (gone[cell.root.i] && !orange.eyeGone[i]) orange.popEye(i, way);
      if (gone[cell.root.i]) for (const p of orange.loose) if (p.kind === 'eye' && p.i === i && p.cord) p.snap(way.clone().multiplyScalar(0.4));
    });
    for (const {tooth, cell} of this.toothCells)
      if (bare[cell.i] && !((shared.teethGone.value >> tooth.id) & 1)) {
        shared.teethGone.value |= 1 << tooth.id;
        mess.bits.throwPip(tooth.at.clone().applyMatrix4(M), V(dice() - 0.5, 0.6, 0.6).transformDirection(M), 0.0125);
      }
    if (bare[this.stemCell.i] && !this.stemGone) {
      this.stemGone = true;
      pieces.push(this.#genGreens(way));
      orange.greens.visible = false;
    }
    return pieces;
  }

  // A piece without holes always looks the same inside, so its picture is kept for the next time.
  #genSolid({cube, pictures}, only, uniforms) {
    const {woundCount, lost, peeled, kept} = uniforms,
      plain = !woundCount.value && !lost.value && !peeled.value && !kept.value;
    if (plain && pictures[only]) return pictures[only];
    const solid = new Solid(uniforms, {
      ...cube,
      n: max(24, min(this.orange.phone ? 40 : this.orange.shared.brisk.value ? 48 : 64, Math.ceil(cube.span / 0.0046))),
    });
    if (plain) {
      solid.kept = true;
      pictures[only] = solid;
    }
    return solid;
  }

  // ---- One loose piece ---- `only`: 1 is just its peel, 2 just its pulp, 0 both
  genPiece(cell, only, {from, way, fast} = {from: heart, way: V(), fast: 0}) {
    const {orange, dice} = this,
      {rig, own, wounds} = orange,
      top = rig.matrices[rig.id.top],
      corners = cell.corners[only];
    const mine = genPieceUniforms(),
      damage = genDamage(),
      picture = genBonePicture(rig.bones.length),
      uniforms = {...orange.shared, ...damage, bones: {value: picture}},
      bones = rig.matrices.map(() => null);
    cell.facets.forEach((facet, i) => mine.facet.value.take(i, facet));
    mine.facets.value = cell.facets.length;
    mine.only.value = only;
    this.#wear({own: mine, damage, cell}, own, wounds);
    const box = genInsideBox(cell.frame, cell.size, uniforms, mine, {part: 0, shard: true, mapped: true}),
      solid = this.#genSolid(cell, only, {...uniforms, ...mine}),
      meshes = [box];
    solid.wear(mine);
    box.renderOrder = 1;
    if (only === 1) box.clear(); // the peel casts its own shadow
    if (only < 2 && cell.geometry) meshes.push(genPeel(cell.geometry, uniforms, orange.sheets, mine).mesh);
    if (only !== 1 && meshes[1] && orange.corners < 1) meshes[1].castShadow = false; // the egg inside is enough

    const away = cell.middle.clone().sub(from),
      size = max(...cell.size),
      small = min(1, 0.055 / size + 0.25),
      wild = () => V(dice() - 0.5, dice() - 0.5, dice() - 0.5);
    // Peel is light, so it flies further.
    const speed = away
      .normalize()
      .transformDirection(top)
      .multiplyScalar((1.1 + 2.0 * dice()) * (0.6 + 0.7 * small) * (cell.outside ? 1.15 : 0.75) * (only === 1 ? 1.25 : 1))
      .addScaledVector(way, 0.35)
      .add(V(dice() - 0.5, 0.9 + 1.3 * dice(), dice() - 0.5))
      .multiplyScalar(fast);
    const lump = new Lump(corners, top, speed, wild().multiplyScalar((20 + 14 * small) * min(1, 0.25 + fast)), 0.003);
    lump.pose = M => writeBones(picture, bones.fill(M));
    const stubs =
      only === 1
        ? []
        : Object.entries(orange.stumps)
            .filter(
              ([id, stump]) =>
                id !== 'belt' && !stump.userData.rides && this.cracks.cellAt(V().setFromMatrixPosition(stump.material.uniforms.boxIn.value)) === cell,
            )
            .map(([, stump]) => stump);
    for (const stump of stubs) {
      stump.userData.rides = true;
      stump.material.uniforms.crumbled = {value: false};
    } // what is left of an arm goes along
    return {kind: 'shard', deep: only !== 1, own: mine, solid, lump, meshes, box, picture, stubs, size: size * 0.8, bone: 'top', age: 0};
  }
  // A piece keeps the holes he already had, and the stubs of what he lost before.
  #wear({own, damage, cell: {middle, size}}, his, wounds) {
    for (const name of ['cutAt', 'cutWay', 'cutRag']) own[name].value.set(his[name].value);
    for (const name of ['beltAt', 'beltWay']) own[name].value.copy(his[name].value);
    own.kept.value = his.kept.value;
    const reach = size.length(),
      near = wounds
        .filter(w => (w.to ? w.x.clone().lerp(w.to, 0.5).distanceTo(middle) - w.x.distanceTo(w.to) / 2 : w.x.distanceTo(middle)) < w.R * 1.6 + reach)
        .sort((a, b) => b.R - a.R)
        .slice(0, 7);
    near.forEach(({x, way, to, R, R2, age}, i) => {
      damage.wounds.value.put(i, x.x, x.y, x.z, R);
      damage.woundWay.value.put(i, way.x, way.y, way.z, R2);
      if (to) damage.woundTo.value.put(i, to.x, to.y, to.z, 1);
      else damage.woundTo.value.put(i, 0, 0, 0, 0);
      damage.woundAge.value[i] = age ?? 0;
    });
    damage.woundCount.value = near.length;
    for (const name of ['lost', 'peeled']) damage[name].value = this.orange.shared[name].value;
  }
  // His stem and leaves, as one piece
  #genGreens(way) {
    const {
        orange: {rig, greens},
        dice,
      } = this,
      {stem, leaf} = rig.id,
      M = rig.matrices[stem].clone(),
      bent = rig.matrices.map(() => new T.Matrix4()),
      picture = genBonePicture(rig.bones.length),
      uniforms = {...greens.material.uniforms, bones: {value: picture}},
      mesh = greens.clone();
    mesh.material = greens.material.clone();
    mesh.material.uniforms = uniforms;
    castShade(mesh, greens.customDepthMaterial.clone());
    mesh.customDepthMaterial.uniforms = uniforms;
    mesh.visible = true;
    const lump = new Lump(
        [V(0.03, 0.86, 0), V(-0.03, 0.86, 0), V(0, 0.9, 0.03), V(0, 0.9, -0.03), V(0.2, 0.93, 0.06), V(-0.12, 0.94, 0.04)],
        M,
        V(0.5 * (dice() - 0.5), 2.6, 0.4).addScaledVector(way, 0.3),
        V(3, 2, -5),
        0.012,
      ),
      over = M.clone().invert().multiply(rig.matrices[leaf]);
    lump.pose = P => {
      for (const m of bent) m.copy(P);
      bent[leaf].multiply(over);
      writeBones(picture, bent);
    };
    return {kind: 'shard', lump, meshes: [mesh], picture, stubs: [], size: 0.06, bone: stem, age: 0};
  }

  // ---- What is missing, as a picture ---- for his shaders
  draw() {
    if (!this.dirty) return;
    this.dirty = false;
    const {
      cracks: {cells},
      bare,
      gone,
      drawn,
      orange: {solid},
    } = this;
    for (const {i, middle, size} of cells) if (bare[i] !== drawn.bare[i] || gone[i] !== drawn.gone[i]) solid.touch(middle, max(...size) + 0.045);
    this.drawn = {bare: [...bare], gone: [...gone]};
    this.cracks.paint(this.bare, this.bytes, 0, 2);
    this.cracks.paint(this.gone, this.bytes, 1, 2);
    this.map.needsUpdate = true;
  }
}

// The first time a piece lands, it leaves a wet spot.
export function wetGround(piece, juice) {
  if (piece.wet || !piece.lump.landed) return;
  piece.wet = true;
  const {x, z} = piece.lump.middle.clone().applyMatrix4(piece.lump.matrix);
  for (let i = 0; i < 3; i++) juice.smear(x + 0.03 * Math.sin(i * 2.1 + x * 40), z + 0.03 * Math.cos(i * 2.1), piece.size * (0.5 + 0.22 * i), 0.45);
}
