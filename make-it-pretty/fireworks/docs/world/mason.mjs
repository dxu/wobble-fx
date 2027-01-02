import * as T from 'three';
import {air} from './air.mjs';

// Collects simple solids into one mesh. Every corner has its own paint and its own glow, so a
// whole bridge or fleet draws in one call.
export class Mason {
  index = []; corners = []; normals = []; paints = []; glows = []; opens = []; edges = [];
  place = new T.Matrix4(); // where the next pieces go
  open = null; // if set, how much of its surroundings a corner of the next pieces sees, from its place and its normal

  // Four corners, counterclockwise as seen from outside, from the lower left one on. If it's only a part of a
  // plate, `more` is how far the plate goes on below it and above it.
  quad(a, b, c, d, paint, glow = [0, 0, 0], more = [0, 0]) {
    const own = [a, b, c, d], [p, q, r, s] = own.map(v => new T.Vector3(...v).applyMatrix4(this.place));
    const normal = q.clone().sub(p).cross(s.clone().sub(p));
    if (normal.lengthSq() < 1e-9) normal.copy(r.clone().sub(q).cross(s.clone().sub(q)));
    normal.normalize();
    const low = p.distanceTo(q), high = s.distanceTo(r), left = p.distanceTo(s), right = q.distanceTo(r), [under, over] = more;
    const edges = [[0, low, under, left + over], [low, 0, under, right + over], [high, 0, right + under, over], [0, high, left + under, over]];
    const all = [p, q, r, s], open = own.map(v => this.open ? this.open(v, normal.toArray()) : 1);
    const first = this.corners.length / 3;
    // Cut it so that a dark corner stays in its corner.
    for (const i of open[0] + open[2] > open[1] + open[3] ? [0, 1, 2, 0, 2, 3] : [1, 2, 3, 1, 3, 0]) this.index.push(first + i);
    for (let i = 0; i < 4; i++) {
      this.corners.push(all[i].x, all[i].y, all[i].z);
      this.normals.push(normal.x, normal.y, normal.z);
      this.paints.push(...paint);
      this.glows.push(...glow);
      this.opens.push(open[i]);
      this.edges.push(...edges[i]);
    }
  }
  // A box around a middle. `top` shrinks its upper end.
  box([x, y, z], [w, h, d], paint, {glow, top = 1} = {}) {
    const [a, b, c] = [w / 2, h / 2, d / 2], at = (i, j, k) => [x + i * a * (j > 0 ? top : 1), y + j * b, z + k * c * (j > 0 ? top : 1)];
    this.quad(at(-1, -1, 1), at(1, -1, 1), at(1, 1, 1), at(-1, 1, 1), paint, glow);
    this.quad(at(1, -1, -1), at(-1, -1, -1), at(-1, 1, -1), at(1, 1, -1), paint, glow);
    this.quad(at(1, -1, 1), at(1, -1, -1), at(1, 1, -1), at(1, 1, 1), paint, glow);
    this.quad(at(-1, -1, -1), at(-1, -1, 1), at(-1, 1, 1), at(-1, 1, -1), paint, glow);
    this.quad(at(-1, 1, 1), at(1, 1, 1), at(1, 1, -1), at(-1, 1, -1), paint, glow);
    this.quad(at(-1, -1, -1), at(1, -1, -1), at(1, -1, 1), at(-1, -1, 1), paint, glow);
  }
  // A square bar from one place to another. `across` is its size sideways and `deep` the other way.
  beam(from, to, across, deep, paint) {
    const a = new T.Vector3(...from), b = new T.Vector3(...to), way = b.clone().sub(a).normalize(), side = new T.Vector3(1, 0, 0).multiplyScalar(deep / 2), up = way.clone().cross(side).setLength(across / 2);
    const at = (end, i, j) => end.clone().addScaledVector(side, i).addScaledVector(up, j).toArray();
    for (const [i, j, k, l] of [[-1, -1, 1, -1], [1, -1, 1, 1], [1, 1, -1, 1], [-1, 1, -1, -1]]) this.quad(at(a, i, j), at(a, k, l), at(b, k, l), at(b, i, j), paint);
  }
  // The same along the bridge: it lies in the plane of x and y.
  bar([ax, ay, z], [bx, by], tall, deep, paint) {
    const size = Math.hypot(bx - ax, by - ay), [u, v] = [(ay - by) / size * tall / 2, (bx - ax) / size * tall / 2], [p, q, r, s] = [[ax - u, ay - v], [bx - u, by - v], [bx + u, by + v], [ax + u, ay + v]], at = ([x, y], way) => [x, y, z + way * deep / 2];
    this.quad(at(p, 1), at(q, 1), at(r, 1), at(s, 1), paint); this.quad(at(q, -1), at(p, -1), at(s, -1), at(r, -1), paint);
    this.quad(at(s, 1), at(r, 1), at(r, -1), at(s, -1), paint); this.quad(at(p, -1), at(q, -1), at(q, 1), at(p, 1), paint);
  }
  // A skin over ribs. Each rib is a list of points, and all have the same number of them.
  loft(ribs, paint) {
    for (let i = 1; i < ribs.length; i++) for (let j = 1; j < ribs[i].length; j++) this.quad(ribs[i - 1][j - 1], ribs[i][j - 1], ribs[i][j], ribs[i - 1][j], paint);
  }
  // `surface` is GLSL for the color that a place has, from its `vPaint`, its `normal`, its `vOpen` and its `vEdge`:
  // how far the left, the right, the lower and the upper edge of its plate are. At night the sky and the city
  // still light everything a little.
  build(uniforms, {declare = '', surface = 'vPaint * (airAt(vec3(normal.x, .25, normal.z)) * 2.2 + lampsOn(vWorld, normal, 0.))'} = {}) {
    const geometry = new T.BufferGeometry(), set = (name, list, size = 3) => geometry.setAttribute(name, new T.Float32BufferAttribute(list, size));
    set('position', this.corners); set('normal', this.normals); set('paint', this.paints); set('glow', this.glows); set('open', this.opens, 1); set('edge', this.edges, 4);
    geometry.setIndex(this.index);
    return new T.Mesh(geometry, new T.ShaderMaterial({
      uniforms,
      vertexShader: `
        attribute vec3 paint, glow;
        attribute float open;
        attribute vec4 edge;
        varying vec3 vWorld, vNormal, vPaint, vGlow;
        varying float vOpen;
        varying vec4 vEdge;
        void main() {
          vEdge = edge;
          vec4 at = modelMatrix * vec4(position, 1.);
          vWorld = at.xyz; vNormal = mat3(modelMatrix) * normal; vPaint = paint; vGlow = glow; vOpen = open;
          gl_Position = projectionMatrix * viewMatrix * at;
        }`,
      fragmentShader: `
        varying vec3 vWorld, vNormal, vPaint, vGlow;
        varying float vOpen;
        varying vec4 vEdge;
        ${air}
        ${declare}
        void main() {
          vec3 normal = normalize(vNormal) * (gl_FrontFacing ? 1. : -1.);
          gl_FragColor = vec4(throughAir(${surface} + vGlow, cameraPosition, vWorld), 1.);
        }`,
    }));
  }
}
