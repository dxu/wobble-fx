import * as T from 'three';
import {genDice} from './dice.mjs';
import {maxFacets} from './piece.mjs';

// Where he can break. Like in most games, this is worked out beforehand, once, and every orange shares it.
//
// Each piece is everything that lies closest to one of a set of scattered points (a Voronoi cell), so
// together they fill him exactly. The cracks between them are bent by noise, so they look torn.
const {min, max, abs, sin, cos, sqrt, floor} = Math,
  V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
export const heart = V(0, 0.6, 0);
const nearest = 5; // how many cells each spot of the grid remembers

export class Cracks {
  // `skin`: how many pieces have peel on them. `core`: how many are only pulp. `grid`: how many spots wide the map of them is.
  constructor(orange, {skin, core, grid = 56}) {
    this.dice = genDice(23);
    this.noise = orange.shared.noiseMap.value.image.data;
    const seeds = this.#scatter(orange, skin, core);
    this.cells = this.#split(orange, seeds);
    this.#giveTriangles(orange.geometry);
    Object.assign(this, {grid, span: 0.7, low: heart.clone().subScalar(0.35)});
    this.#fillGrid();
  }

  // Points spread evenly under his skin and in his middle, then shaken so that no two pieces are alike.
  #scatter(orange, skin, core) {
    const {dice} = this,
      p = V();
    const reach = way => {
      let r = 0.2;
      while (r < 0.33 && orange.depthAt(p.copy(heart).addScaledVector(way, r)) > 0) r += 0.003;
      return r;
    }; // how far his skin is from his middle, that way
    const shell = (count, shake, far) =>
      Array.from({length: count}, (_, i) => {
        const y = 1 - (2 * (i + 0.5)) / count,
          r = sqrt(1 - y * y),
          way = V(cos(i * 2.39996) * r, y, sin(i * 2.39996) * r)
            .add(V(dice() - 0.5, dice() - 0.5, dice() - 0.5).multiplyScalar(shake / sqrt(count)))
            .normalize();
        return way.multiplyScalar(far(way)).add(heart);
      });
    return [...shell(skin, 3.4, way => reach(way) - 0.02 - 0.035 * dice()), ...shell(core, 3.0, () => 0.17 * dice() ** 0.5)];
  }
  // Which points lie closest to which seed tells where each piece is, how big it is and what it touches.
  #split(orange, seeds) {
    const {dice} = this,
      all = seeds.map(at => ({at, spots: [], touches: new Map()})),
      p = V();
    for (let n = 0; n < 60000; n++) {
      p.set(dice() - 0.5, dice() - 0.5, dice() - 0.5)
        .multiplyScalar(0.66)
        .add(heart);
      if (orange.depthAt(p) < 0) continue;
      let first = -1,
        second = -1,
        a = 9,
        b = 9;
      seeds.forEach((seed, i) => {
        const far = seed.distanceToSquared(p);
        if (far < a) {
          b = a;
          second = first;
          a = far;
          first = i;
        } else if (far < b) {
          b = far;
          second = i;
        }
      });
      all[first].spots.push(p.clone());
      all[first].touches.set(second, (all[first].touches.get(second) ?? 0) + 1);
    }
    const kept = all.filter(cell => cell.spots.length > 12),
      cells = kept.map(({at, spots, touches}, i) => {
        const middle = spots.reduce((sum, p) => sum.add(p), V()).divideScalar(spots.length),
          out = middle.clone().sub(heart).normalize(),
          side = V(0.31, 0.52, 0.79).cross(out).normalize(),
          over = out.clone().cross(side);
        const facets = [...touches]
          .sort((a, b) => b[1] - a[1])
          .slice(0, maxFacets)
          .map(([j]) => {
            const way = seeds[j].clone().sub(at).normalize();
            return new T.Vector4(...way, way.dot(seeds[j].clone().add(at).multiplyScalar(0.5)));
          });
        const size = V(...[side, over, out].map(axis => max(...spots.map(p => abs(p.clone().sub(middle).dot(axis)))) + 0.018));
        // The cube around it, with room for how far the cracks bend
        const box = new T.Box3().setFromPoints(spots),
          span = max(...box.getSize(V())) + 0.05,
          cube = {span, low: box.getCenter(V()).subScalar(span / 2)};
        // The spots that stick out furthest are what it lands on.
        const corners = [-1, 1]
          .flatMap(x => [-1, 1].flatMap(y => [-1, 1].map(z => side.clone().multiplyScalar(x).addScaledVector(over, y).addScaledVector(out, z))))
          .map(way => spots.reduce((best, p) => (p.dot(way) > best.dot(way) ? p : best)).clone());
        const outside = spots.some(p => orange.depthAt(p) < 0.012);
        // Peel and pulp can come off one after the other. Then each of them lands on its own part of the piece.
        const only = (deep, step) =>
          corners.map(p => {
            const q = p.clone(),
              way = p.clone().sub(heart).normalize();
            while (step > 0 ? orange.depthAt(q) > deep : orange.depthAt(q) < deep) q.addScaledVector(way, step);
            return q;
          });
        return {
          i,
          at,
          middle,
          out,
          facets,
          size,
          cube,
          pictures: [],
          corners: outside ? [corners, only(0.022, 0.004), only(0.024, -0.004)] : [corners, corners, corners],
          outside,
          share: spots.length,
          frame: new T.Matrix4().makeBasis(side, over, out).setPosition(middle),
          index: [],
        };
      });
    const whole = cells.reduce((sum, cell) => sum + cell.share, 0),
      number = new Map(kept.map((cell, i) => [seeds.indexOf(cell.at), i]));
    for (const cell of cells) {
      cell.share /= whole;
      cell.beside = new Set();
    }
    kept.forEach(({touches}, i) => {
      for (const [seed, many] of touches)
        if (many > 5 && number.has(seed)) {
          const j = number.get(seed);
          cells[i].beside.add(cells[j]);
          cells[j].beside.add(cells[i]);
        }
    });
    return cells;
  }
  // The part of the peel that each piece could show. Its shader trims the edges.
  #giveTriangles(whole) {
    const {index, attributes} = whole,
      {position} = attributes,
      {cells} = this,
      near = new Uint8Array(position.count * cells.length),
      p = V();
    for (let i = 0; i < position.count; i++) {
      p.fromBufferAttribute(position, i);
      const far = cells.map(({at}) => at.distanceTo(p)),
        least = min(...far);
      far.forEach((d, c) => {
        if (d < least + 0.062) near[i * cells.length + c] = 1;
      });
    }
    for (let i = 0; i < index.count; i += 3) {
      const corners = [index.array[i], index.array[i + 1], index.array[i + 2]];
      cells.forEach((cell, c) => {
        if (cell.outside && corners.some(v => near[v * cells.length + c])) cell.index.push(...corners);
      });
    }
    for (const cell of cells) {
      if (!cell.index.length) continue;
      cell.geometry = new T.BufferGeometry();
      cell.geometry.userData.kept = true; // it can break off again after he is put back
      for (const [name, attribute] of Object.entries(attributes)) cell.geometry.setAttribute(name, attribute);
      cell.geometry.setIndex(new T.BufferAttribute(new Uint16Array(cell.index), 1));
    }
  }

  // ---- A grid of spots through him ---- Each one knows which cells are closest, so what is missing can be drawn from it quickly.
  #fillGrid() {
    const {grid: n, span, low, cells} = this,
      p = V();
    this.closest = new Uint8Array(n ** 3 * nearest);
    this.far = new Float32Array(n ** 3 * nearest);
    for (let z = 0, o = 0; z < n; z++)
      for (let y = 0; y < n; y++)
        for (let x = 0; x < n; x++, o += nearest) {
          this.#bend(
            p
              .set(x, y, z)
              .multiplyScalar(span / (n - 1))
              .add(low),
          );
          for (let k = 0; k < nearest; k++) this.far[o + k] = 9;
          for (let c = 0; c < cells.length; c++) {
            const d = cells[c].at.distanceToSquared(p);
            if (d >= this.far[o + nearest - 1]) continue;
            let k = nearest - 1;
            for (; k > 0 && this.far[o + k - 1] > d; k--) {
              this.far[o + k] = this.far[o + k - 1];
              this.closest[o + k] = this.closest[o + k - 1];
            }
            this.far[o + k] = d;
            this.closest[o + k] = c;
          }
        }
  }
  // The same noise and the same large bends as in piece.mjs
  #noiseAt(x, y, z) {
    const {noise} = this,
      i = floor(x),
      j = floor(y),
      k = floor(z),
      soft = t => t * t * (3 - 2 * t),
      a = soft(x - i),
      b = soft(y - j),
      c = soft(z - k);
    let sum = 0;
    for (let d = 0; d < 2; d++)
      for (let e = 0; e < 2; e++) {
        const row = (((k + d) & 63) * 64 + ((j + e) & 63)) * 64,
          p = e ? b : 1 - b,
          q = d ? c : 1 - c;
        sum += (1 - a) * p * q * T.DataUtils.fromHalfFloat(noise[row + (i & 63)]);
        sum += a * p * q * T.DataUtils.fromHalfFloat(noise[row + ((i + 1) & 63)]);
      }
    return sum;
  }
  #bend(p) {
    const x = p.x * 13,
      y = p.y * 13,
      z = p.z * 13,
      way = k => 0.034 * (this.#noiseAt(x + k, y + k, z + k) - 0.5);
    return p.set(p.x + way(2), p.y + way(6), p.z + way(11));
  }
  // Which spot of the grid a resting point is closest to
  spot(p) {
    const {grid: n, span, low} = this,
      at = v => max(0, min(n - 1, Math.round((v / span) * (n - 1))));
    return (at(p.z - low.z) * n + at(p.y - low.y)) * n + at(p.x - low.x);
  }
  // Which piece holds a resting point
  cellAt(p) {
    return this.cells[this.closest[this.spot(p) * nearest]];
  }
  // How deep each spot lies in the pieces that `lost` names, as a byte: 128 is right on the crack, and every step is a third of a millimeter.
  // Between two cells, the crack runs halfway between their seeds.
  paint(lost, bytes, offset, stride) {
    const {closest, far, cells} = this,
      seeds = cells.map(cell => cell.at),
      apart = (this.apart ??= seeds.map(a => seeds.map(b => 2 * a.distanceTo(b))));
    for (let i = 0, o = 0; o < closest.length; i++, o += nearest) {
      let out = -1,
        stay = -1;
      for (let k = 0; k < nearest && (out < 0 || stay < 0); k++)
        if (lost[closest[o + k]]) {
          if (out < 0) out = k;
        } else if (stay < 0) stay = k;
      const deep = out < 0 ? -1 : stay < 0 ? 1 : (far[o + stay] - far[o + out]) / apart[closest[o + stay]][closest[o + out]];
      bytes[i * stride + offset] = max(0, min(255, 128 + deep * 3187.5));
    }
  }
}
