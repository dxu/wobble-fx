import * as T from 'three';
import {genGhost} from './body.mjs';
import {Eyeball} from './eyeball.mjs';
import {Rig} from './rig.mjs';
import {Walker} from './walk.mjs';

// What players never see, drawn as light on top of the picture, like the hitboxes:
//   pose    where his walk alone would put him, without the shoves
//   limb    the limb that is hidden on his body after a loose copy took its place
//   mask    the balls inside of which his skin isn't drawn
//   joints  the points that physics moves, and what holds them together
//   plane   the flat sheet a blade cuts along
//   links   which of his pieces touch each other. What no longer touches the rest is red
const {max} = Math,
  V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z),
  up = V(0, 1, 0),
  mint = 'vec3(.38, 1., .72)',
  red = 'vec3(1., .22, .10)',
  most = 700;
const ease = t => {
  t = T.MathUtils.clamp(t, 0, 1);
  return t * t * (3 - 2 * t);
};

export class Marks {
  constructor(orange) {
    this.orange = orange;
    this.group = new T.Group();
    this.show = {pose: 0, limb: 0, mask: 0, joints: 0, plane: 0, links: 0}; // how clearly each one shows, 0 to 1
    this.balls = genMany(
      new T.SphereGeometry(1, 48, 32),
      `float edge = 1. - abs(dot(normalize(vN), normalize(vV))); gl_FragColor = vec4(${mint}, vShow * (.05 + .95 * smoothstep(.42, .92, edge)));`,
    );
    const genLinks = color => genMany(new T.CylinderGeometry(1, 1, 1, 12, 1, true), `gl_FragColor = vec4(${color}, vShow * .85);`),
      genDots = color =>
        genMany(
          new T.SphereGeometry(1, 20, 14),
          `float edge = 1. - abs(dot(normalize(vN), normalize(vV))); gl_FragColor = vec4(mix(vec3(1.), ${color}, smoothstep(.35, .75, edge)), vShow);`,
        );
    this.links = genLinks(mint);
    this.dots = genDots(mint);
    this.looseLinks = genLinks(red);
    this.looseDots = genDots(red);
    this.many = [this.balls, this.links, this.dots, this.looseLinks, this.looseDots];
    this.sheet = genSheet();
    this.group.add(...this.many);
    orange.flashes.add(this.sheet); // it stands in the picture, so that he sticks out of both sides
    this.cut = null; // the last one a blade made
    this.ghosts = new Map(); // one for each limb that came off
  }
  clear() {
    for (const ghost of this.ghosts.values()) this.group.remove(...ghost.meshes);
    this.ghosts.clear();
    this.cut = null;
  }
  // A blade starts to go through `at`, along `way`. `normal` stands on the cut.
  slice({at, normal, way}) {
    const n = normal.clone().normalize(),
      w = way.clone().addScaledVector(n, -way.dot(n)).normalize();
    this.cut = {age: 0, place: new T.Matrix4().makeBasis(w, n.clone().cross(w), n).setPosition(at)};
  }
  step(dt) {
    if (this.cut) this.cut.age += dt;
  }

  draw() {
    const {show, many: all, sheet, cut} = this;
    for (const many of all) many.count = 0;
    this.#drawPose();
    this.#drawLimbs();
    if (show.mask > 0.01) this.#drawMasks();
    if (show.joints > 0.01 && !this.orange.home) this.#drawJoints();
    if (show.links > 0.01) this.#drawLinks();
    for (const many of all) {
      many.visible = many.count > 0;
      many.instanceMatrix.needsUpdate = many.geometry.attributes.show.needsUpdate = true;
    }
    sheet.visible = show.plane > 0.01 && !!cut && cut.age < 1.1;
    if (!sheet.visible) return;
    sheet.matrix.copy(cut.place);
    sheet.matrixWorldNeedsUpdate = true;
    sheet.material.uniforms.show.value = show.plane * ease(cut.age / 0.07) * (1 - ease((cut.age - 0.35) / 0.7));
    sheet.material.uniforms.far.value = ease(cut.age / 0.16);
  }

  // A second skeleton that walks in step with him, but never feels a hit.
  #drawPose() {
    const {orange, show} = this,
      shown = show.pose > 0.01 && !orange.burst && orange.walker.gait === 'walk';
    if (!shown) {
      if (this.pose) for (const mesh of this.pose.meshes) mesh.visible = false;
      return;
    }
    this.pose ??= this.#genPose();
    const {rig, walker, meshes, strength} = this.pose;
    Object.assign(walker, {time: orange.walker.time, age: orange.walker.age});
    walker.step(0);
    rig.stand(orange.base);
    rig.upload();
    strength.value = show.pose;
    for (const mesh of meshes) mesh.visible = true;
  }
  #genPose() {
    const {orange} = this,
      rig = new Rig(orange.rig.bones.map(b => ({...b, from: b.from.toArray(), to: b.to.toArray()}))),
      walker = new Walker(rig, orange.actor),
      strength = {value: 1};
    const meshes = genGhost(orange.geometry, {...orange.shared, bones: {value: rig.picture}}, orange.own, strength);
    this.group.add(...meshes);
    return {rig, walker, meshes, strength};
  }

  #drawLimbs() {
    const {orange, show, ghosts, group} = this;
    for (const piece of orange.loose)
      if (piece.chain && !piece.site.digit && show.limb > 0.01 && !ghosts.has(piece)) {
        const strength = {value: 0},
          meshes = genGhost(piece.meshes[0].geometry, orange.shared, piece.own, strength, 0.16);
        group.add(...meshes);
        ghosts.set(piece, {meshes, strength});
      }
    for (const [piece, {meshes, strength}] of ghosts) {
      strength.value = show.limb * ease(piece.age / 0.1) * (orange.burst ? 0 : 1);
      for (const mesh of meshes) mesh.visible = strength.value > 0.01;
      if (!orange.loose.includes(piece)) {
        group.remove(...meshes);
        ghosts.delete(piece);
      }
    }
  }

  #drawMasks() {
    const {
      orange: {wounds, rig, burst},
      show,
    } = this;
    if (burst) return;
    for (const w of wounds) {
      if (w.to || w.socket) continue;
      const age = w.age ?? 0,
        seen = w.shown ? 1 : ease(age / 0.05) * (1 - ease((age - 0.55) / 0.5));
      if (seen > 0.01)
        put(
          this.balls,
          matrix.multiplyMatrices(
            rig.matrices[w.bone ?? rig.id.top],
            place.makeTranslation(w.x.x, w.x.y, w.x.z).scale(size.setScalar(max(0.012, w.r) * 1.22)),
          ),
          seen * show.mask,
        );
    }
  }

  #drawLinks() {
    const {
        orange: {shatter, rig, burst},
        show,
        dots,
        links,
        looseDots,
        looseLinks,
      } = this,
      M = rig.matrices[rig.id.top],
      at = cell => cell.middle.clone().applyMatrix4(M);
    if (burst) return;
    shatter.groups.forEach(({cells}, i) => {
      const places = new Map(cells.map(cell => [cell, at(cell)]));
      for (const [cell, p] of places) {
        putDot(i ? looseDots : dots, p, 0.0085, show.links);
        for (const other of cell.beside)
          if (other.i > cell.i && places.has(other)) putLink(i ? looseLinks : links, p, places.get(other), 0.0018, show.links * 0.8);
      }
    });
  }

  #drawJoints() {
    const {
        orange: {loose},
        show,
        dots,
        links,
      } = this,
      dot = (p, r) => putDot(dots, p, r, show.joints),
      link = (a, b, r) => putLink(links, a, b, r, show.joints);
    for (const piece of loose) {
      if (piece instanceof Eyeball && piece.cord) {
        piece.at.forEach((p, i) => {
          dot(p, 0.0062);
          if (i) link(piece.at[i - 1], p, 0.0016);
        });
      } else if (piece.chain && !piece.site.digit && !piece.hanging) {
        for (const {a, b} of piece.chain.links) link(a.p, b.p, 0.0034);
        for (const {p} of piece.chain.nodes) dot(p, 0.0135);
      }
    }
  }
}

const matrix = new T.Matrix4(),
  place = new T.Matrix4(),
  size = V(),
  turn = new T.Quaternion();
function put(many, where, strength) {
  if (many.count === most) return;
  many.geometry.attributes.show.setX(many.count, strength);
  many.setMatrixAt(many.count++, where);
}
function putDot(many, p, r, strength) {
  put(many, matrix.makeTranslation(p.x, p.y, p.z).scale(size.setScalar(r)), strength);
}
function putLink(many, a, b, r, strength) {
  const way = b.clone().sub(a),
    long = way.length();
  if (long > 1e-4)
    put(many, matrix.compose(a.clone().lerp(b, 0.5), turn.setFromUnitVectors(up, way.divideScalar(long)), size.set(r, long, r)), strength);
}
// Many copies of one small shape, each as clear as its own `show` says
function genMany(geometry, body) {
  geometry.setAttribute('show', new T.InstancedBufferAttribute(new Float32Array(most), 1).setUsage(T.DynamicDrawUsage));
  const many = new T.InstancedMesh(
    geometry,
    new T.ShaderMaterial({
      transparent: true,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      vertexShader: `attribute float show; varying vec3 vN, vV; varying float vShow;
      void main() {
        mat4 at = viewMatrix * instanceMatrix;
        vec4 view = at * vec4(position, 1.);
        vN = transpose(inverse(mat3(at))) * normal;
        vV = -view.xyz;
        vShow = show;
        gl_Position = projectionMatrix * view;
      }
      `,
      fragmentShader: `varying vec3 vN, vV; varying float vShow; void main() { ${body} }`,
    }),
    most,
  );
  return Object.assign(many, {frustumCulled: false, count: 0, renderOrder: 1});
}
// A square sheet with a fine grid. It opens in the direction of the cut.
function genSheet() {
  const sheet = new T.Mesh(
    new T.PlaneGeometry(0.66, 0.66),
    new T.ShaderMaterial({
      uniforms: {show: {value: 0}, far: {value: 0}},
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      vertexShader: 'varying vec2 at; void main() { at = uv; gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.); }',
      fragmentShader: `varying vec2 at; uniform float show, far;
      float line(vec2 p, float wide) { vec2 off = abs(fract(p - .5) - .5) / fwidth(p); return 1. - min(1., min(off.x, off.y) / wide); }
      void main() {
        if (at.x > far) discard;
        vec2 rim = min(at, 1. - at) / fwidth(at);
        float border = 1. - smoothstep(2., 3.5, min(rim.x, rim.y)), front = far < .999 ? smoothstep(far - .12, far, at.x) : 0.;
        gl_FragColor = vec4(vec3(.10, 1.5, .85), show * max(max(border * .95, .34 * line(at * 8., 1.2)), .13 + .5 * front));
      }`,
    }),
  );
  return Object.assign(sheet, {matrixAutoUpdate: false, frustumCulled: false, visible: false});
}
